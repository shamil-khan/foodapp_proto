import {
  type DbExecutor,
  MerchantSettlementTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  TENANT_PERMISSIONS,
  type UnitOfWork,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import type { BillingSettlementService } from '@/billing/application/commands';
import type { PaymentChannelMode } from '@/billing/domain/billing-events';
import type { EventBus } from '@/core/application/event-bus';
import type { ScopedFactory } from '@/core/application/scoped-factory';
import { formatMoney, money, roundMoney } from '@/core/domain/money';
import { AppLogger } from '@/logger';

export class BillingSettlementEventHandler {
  private readonly log = new AppLogger('billing-events');
  private readonly uow: UnitOfWork;
  private readonly billingServiceFactory: ScopedFactory<BillingSettlementService>;

  constructor(uow: UnitOfWork, billingServiceFactory: ScopedFactory<BillingSettlementService>) {
    this.uow = uow;
    this.billingServiceFactory = billingServiceFactory;
  }

  /**
   * Atomically claims an event inside an active UnitOfWork transaction so any
   * downstream handler error rolls back the claim and allows safe retries.
   */
  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId,
        consumerName: 'BillingSettlementEventHandler',
      })
      .onConflictDoNothing([
        pCols.eventId,
      ])
      .returning([
        pCols.eventId,
      ])
      .compile();

    const row = await tx.queryOne(ins);
    return Boolean(row);
  }

  // 3. In `register(eventBus)`, claim inside `this.uow.transaction`:
  public register(eventBus: EventBus): void {
    eventBus.subscribe('OrderSettlementFinancialsRequested', async (event) => {
      const p = event.payload as {
        readonly orderId: string;
        readonly branchId: string;
        readonly brandId: string;
        readonly customerId?: string;
        readonly paymentMethod: PaymentChannelMode;
        readonly gatewayReference?: string;
        readonly subtotal: string;
        readonly vat: string;
        readonly deliveryFee: string;
        readonly loyaltyDiscount: string;
        readonly allowLoyaltyEarn: boolean;
      };

      const scoped = this.billingServiceFactory({
        requestId: event.metadata.requestId ?? `event-billing-${Date.now()}`,
        actorId: event.metadata.actorId,
        actorSource: 'POS_STAFF',
        brandId: p.brandId,
        branchId: p.branchId,
        permissions: TENANT_PERMISSIONS,
      });

      try {
        // Atomic transaction: ProcessedEvent claim + FinancialLedger double-entry lines commit together;
        // BillingSettlementRecorded is published strictly post-commit.
        const events = await this.uow.transaction(async (tx) => {
          if (!(await this.claimEventOnce(event.eventId, tx))) return null;

          const res = await scoped.service.recordOrderFinancials({
            orderId: p.orderId,
            branchId: p.branchId,
            brandId: p.brandId,
            customerId: p.customerId,
            paymentMethod: p.paymentMethod,
            gatewayReference: p.gatewayReference,
            subtotal: new Decimal(p.subtotal),
            vat: new Decimal(p.vat),
            deliveryFee: new Decimal(p.deliveryFee),
            loyaltyDiscount: new Decimal(p.loyaltyDiscount),
            allowLoyaltyEarn: p.allowLoyaltyEarn,
            actorId: event.metadata.actorId,
            tx,
            deferPublish: true,
          });
          if (!res.ok) {
            throw new Error(`${res.error.code}: ${res.error.message}`);
          }
          return res.value;
        });

        if (events) {
          await eventBus.publish(events);
          this.log.info`Recorded double-entry financials for order ${p.orderId}`;
        }
      } finally {
        await scoped.dispose();
      }
    });

    eventBus.subscribe('MerchantLoyaltyOffsetApplied', async (event) => {
      const p = event.payload as {
        readonly settlementId: string;
        readonly brandId: string;
        readonly offset: string;
        readonly markPaidReference?: string;
      };

      const mCols = MerchantSettlementTable.cols;
      await this.uow.transaction(async (tx) => {
        if (!(await this.claimEventOnce(event.eventId, tx))) return;

        const sel = sqlSelect(MerchantSettlementTable)
          .select([
            mCols.id,
            mCols.grossOnlinePayable,
            mCols.cashCommissionReceivable,
          ])
          .whereEq(mCols.id, p.settlementId)
          .activeOnly()
          .compile();
        const row = await tx.queryOne(sel);
        if (!row) return;

        const offset = roundMoney(p.offset);
        const nextPayout = roundMoney(
          money(row.grossOnlinePayable).minus(money(row.cashCommissionReceivable)).plus(offset),
        );
        const upd = sqlUpdate(MerchantSettlementTable)
          .set({
            loyaltyFeeOffset: formatMoney(offset),
            netPayout: formatMoney(nextPayout),
            status: p.markPaidReference ? 'PAID' : 'PENDING_PAYOUT',
            payoutReference: p.markPaidReference ?? undefined,
            paidAt: p.markPaidReference ? new Date() : undefined,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(mCols.id, p.settlementId)
          .compile();
        await tx.execute(upd);
        this.log
          .info`Applied ${formatMoney(offset)} loyalty offset to settlement ${p.settlementId}`;
      });
    });
  }
}
