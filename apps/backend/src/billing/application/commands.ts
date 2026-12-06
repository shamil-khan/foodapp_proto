import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandTable,
  type DbExecutor,
  FinancialLedgerTable,
  MerchantSettlementTable,
  OrderTable,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import type { PaymentGatewayPort } from '@/billing/application/payment-gateway-port';
import { FinancialLedgerAggregate } from '@/billing/domain/billing-aggregate';
import type {
  BillingSettlementRecordedPayload,
  MerchantLoyaltyOffsetRequestedPayload,
  PaymentChannelMode,
} from '@/billing/domain/billing-events';
import { StandardVatStrategy } from '@/billing/domain/vat-strategy';
import type { BillingRepository } from '@/billing/infrastructure/billing-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import { formatMoney, money, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export class BillingSettlementService {
  private readonly uow: UnitOfWork;
  private readonly repo: BillingRepository;
  private readonly eventBus: EventBus;
  private readonly vatStrategy = new StandardVatStrategy();

  constructor(uow: UnitOfWork, repo: BillingRepository, eventBus: EventBus) {
    this.uow = uow;
    this.repo = repo;
    this.eventBus = eventBus;
  }

  async recordOrderFinancials(params: {
    readonly orderId: string;
    readonly branchId: string;
    readonly brandId: string;
    readonly customerId?: string;
    readonly paymentMethod: PaymentChannelMode;
    readonly gatewayReference?: string;
    readonly subtotal: Decimal;
    readonly vat: Decimal;
    readonly deliveryFee: Decimal;
    readonly loyaltyDiscount: Decimal;
    readonly allowLoyaltyEarn: boolean;
    readonly actorId: string;
    readonly tx?: DbExecutor;
    readonly deferPublish?: boolean;
  }): Promise<Result<readonly DomainEvent<unknown>[]>> {
    const exec = params.tx ?? this.uow;
    const rCols = BrandTable.cols;
    const rQ = sqlSelect(BrandTable)
      .select([
        rCols.platformFeeRate,
      ])
      .whereEq(rCols.id, params.brandId)
      .activeOnly()
      .compile();
    const rRow = await exec.queryOne(rQ);
    const commissionRate = new Decimal(rRow?.platformFeeRate ?? '15.00');
    const commissionNet = roundMoney(params.subtotal.mul(commissionRate).div(100));
    const commissionVat = this.vatStrategy.calculateCommissionVat(commissionNet);

    const state = await this.repo.loadBrandLedgerState(params.brandId, exec);
    const ledger = FinancialLedgerAggregate.fromSnapshot(params.brandId, state);
    const rec = ledger.recordOrderSettlement(
      {
        ...params,
        commissionRatePercent: commissionRate,
        commissionVat: commissionVat,
      },
      {
        actorId: params.actorId,
        brandId: params.brandId,
      },
    );
    if (!rec.ok) return rec;

    const events = ledger.pullDomainEvents();
    const writeLines = async (workTx: DbExecutor): Promise<void> => {
      for (const ev of events) {
        if (ev.eventType === 'BillingSettlementRecorded') {
          const p = ev.payload as BillingSettlementRecordedPayload;
          await this.repo.appendJournalLines(
            {
              orderId: p.orderId,
              branchId: p.branchId,
              brandId: p.brandId,
              lines: p.journalLines,
              actorId: params.actorId,
            },
            workTx,
          );
        }
      }
    };

    if (params.tx) {
      await writeLines(params.tx);
    } else {
      await this.uow.transaction(writeLines);
    }

    if (!params.deferPublish) {
      await this.eventBus.publish(events);
    }
    return ok(events);
  }
}

export interface RefundOrderCommand
  extends Command<
    Result<{
      readonly refundReference: string;
    }>
  > {
  readonly orderId: string;
  readonly amount: string;
  readonly reason: string;
}

export class RefundOrderHandler
  implements
    CommandHandler<
      RefundOrderCommand,
      Result<{
        readonly refundReference: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly repo: BillingRepository;
  private readonly gateway: PaymentGatewayPort;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    repo: BillingRepository,
    gateway: PaymentGatewayPort,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.repo = repo;
    this.gateway = gateway;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: RefundOrderCommand): Promise<
    Result<{
      readonly refundReference: string;
    }>
  > {
    const oCols = OrderTable.cols;
    const oQ = sqlSelect(OrderTable).whereEq(oCols.id, cmd.orderId).activeOnly().compile();
    const order = await this.uow.queryOne(oQ);
    if (!order) {
      return err(new DomainError('ORDER_NOT_FOUND', 'Order not found.', 404));
    }

    const access = this.authz.assertBranchAccess(order.branchId, 'orders:settle');
    if (!access.ok) return access;

    const refundAmt = roundMoney(cmd.amount);
    const grossTotal = roundMoney(order.totalAmount);
    if (refundAmt.lte(0) || refundAmt.gt(grossTotal)) {
      return err(new DomainError('INVALID_REFUND', 'Refund amount exceeds order total.', 400));
    }
    let brandId = this.request.brandId ?? '';
    if (!brandId) {
      const bCols = BrandBranchTable.cols;
      const bQ = sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
        ])
        .whereEq(bCols.id, order.branchId)
        .activeOnly()
        .compile();
      const branchRow = await this.uow.queryOne(bQ);
      brandId = branchRow?.brandId ?? '';
    }

    const fCols = FinancialLedgerTable.cols;
    const prevRefundQ = sqlSelect(FinancialLedgerTable)
      .select([
        fCols.debitAmount,
      ])
      .whereEq(fCols.orderId, order.id)
      .whereEq(fCols.accountCode, 'MERCHANT_PAYABLE')
      .activeOnly()
      .compile();

    try {
      const outcome = await this.uow.transaction(async (tx) => {
        await tx.executeRaw(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
          `refund:order:${order.id}`,
        ]);

        const prevRefundRows = await tx.queryMany(prevRefundQ);
        const alreadyRefunded = prevRefundRows.reduce(
          (acc, r) => acc.plus(new Decimal(r.debitAmount)),
          new Decimal(0),
        );
        if (alreadyRefunded.plus(refundAmt).gt(grossTotal)) {
          return null;
        }

        const gwRes = await this.gateway.refundCharge({
          providerReference: order.idempotencyKey ?? order.id,
          amount: refundAmt,
          reason: cmd.reason,
        });
        if (gwRes.status === 'FAILED') {
          throw new DomainError('GATEWAY_REFUND_FAILED', 'Payment gateway rejected refund.', 502);
        }

        await this.repo.appendJournalLines(
          {
            orderId: order.id,
            branchId: order.branchId,
            brandId,
            lines: [
              {
                accountCode: 'MERCHANT_PAYABLE',
                side: 'DEBIT',
                amount: formatMoney(refundAmt),
                description: `Refund debit for order ${order.id}: ${cmd.reason}`,
              },
              {
                accountCode: 'PLATFORM_GATEWAY_CLEARING',
                side: 'CREDIT',
                amount: formatMoney(refundAmt),
                description: `Gateway refund credit (${gwRes.refundReference})`,
              },
            ],
            actorId: this.request.actorId,
          },
          tx,
        );

        return {
          refundReference: gwRes.refundReference,
        };
      });

      if (!outcome) {
        return err(
          new DomainError('INVALID_REFUND', 'Cumulative refund amount exceeds order total.', 400),
        );
      }

      return ok(outcome);
    } catch (error) {
      if (error instanceof DomainError) return err(error);
      throw error;
    }
  }
}

export interface SettleMerchantCommand
  extends Command<
    Result<{
      readonly settlementId: string;
      readonly netPayout: string;
    }>
  > {
  readonly brandId: string;
  readonly applyLoyaltyOffset?: boolean;
  readonly markPaidReference?: string;
}

export class SettleMerchantHandler
  implements
    CommandHandler<
      SettleMerchantCommand,
      Result<{
        readonly settlementId: string;
        readonly netPayout: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly repo: BillingRepository;
  private readonly eventBus: EventBus;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    repo: BillingRepository,
    eventBus: EventBus,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.repo = repo;
    this.eventBus = eventBus;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SettleMerchantCommand): Promise<
    Result<{
      readonly settlementId: string;
      readonly netPayout: string;
    }>
  > {
    const access = this.authz.assertBrandAccess(
      cmd.brandId,
      'ledger:read',
      'platform:support:billing-settle',
    );
    if (!access.ok) return access;

    const rCols = BrandTable.cols;
    const rQ = sqlSelect(BrandTable)
      .select([
        rCols.isActiveOverride,
      ])
      .whereEq(rCols.id, cmd.brandId)
      .activeOnly()
      .compile();

    const brand = await this.uow.queryOne(rQ);
    if (!brand) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Merchant not found.', 404));
    }
    if (!brand.isActiveOverride) {
      return err(
        new DomainError(
          'MERCHANT_FROZEN',
          'Payout blocked: merchant account is suspended/frozen.',
          403,
        ),
      );
    }

    const ledgerState = await this.repo.loadBrandLedgerState(cmd.brandId);
    const grossOnline = money(ledgerState.merchantPayable);
    const cashReceivable = money(ledgerState.cashCommissionReceivable);
    if (grossOnline.isZero() && cashReceivable.isZero()) {
      return err(new DomainError('NOTHING_TO_SETTLE', 'No unsettled billing entries found.', 409));
    }
    const netPayout = roundMoney(grossOnline.minus(cashReceivable));
    const shouldRequestOffset = Boolean(cmd.applyLoyaltyOffset && cashReceivable.gt(0));
    const now = new Date();

    // Atomic transaction: MerchantSettlement creation + FinancialLedger settlementId binding
    // (+ optional markPaidReference update) commit together before emitting offset event.
    const settlementId = await this.uow.transaction(async (tx) => {
      const createdId = await this.repo.createMerchantSettlement(
        {
          brandId: cmd.brandId,
          periodStart: new Date(now.getTime() - 7 * 86_400_000),
          periodEnd: now,
          grossOnlinePayable: formatMoney(grossOnline),
          cashCommissionReceivable: formatMoney(cashReceivable),
          loyaltyFeeOffset: '0.00',
          commissionVat: '0.00',
          netPayout: formatMoney(netPayout),
          status: cmd.markPaidReference && !shouldRequestOffset ? 'PAID' : 'PENDING_PAYOUT',
          actorId: this.request.actorId,
        },
        tx,
      );

      if (cmd.markPaidReference && !shouldRequestOffset) {
        const mCols = MerchantSettlementTable.cols;
        const markPaid = sqlUpdate(MerchantSettlementTable)
          .set({
            payoutReference: cmd.markPaidReference,
            paidAt: now,
          })
          .withAuditBump(this.request.actorId)
          .whereEq(mCols.id, createdId)
          .compile();
        await tx.execute(markPaid);
      }

      return createdId;
    });

    if (shouldRequestOffset) {
      // Published strictly post-commit so LoyaltySettlementEventHandler never sees an uncommitted settlementId.
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: settlementId,
          aggregateType: 'MerchantSettlement',
          eventType: 'MerchantLoyaltyOffsetRequested',
          version: 1,
          occurredAt: now,
          payload: {
            settlementId,
            brandId: cmd.brandId,
            maxOffset: formatMoney(cashReceivable),
            markPaidReference: cmd.markPaidReference,
          } satisfies MerchantLoyaltyOffsetRequestedPayload,
          metadata: {
            requestId: this.request.requestId,
            actorId: this.request.actorId,
            brandId: cmd.brandId,
          },
        },
      ]);
    }

    return ok({
      settlementId,
      netPayout: formatMoney(netPayout),
    });
  }
}
