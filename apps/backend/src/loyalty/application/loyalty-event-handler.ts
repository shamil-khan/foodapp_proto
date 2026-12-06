import * as crypto from 'node:crypto';
import {
  CUSTOMER_PERMISSIONS,
  type DbExecutor,
  ProcessedEventTable,
  sqlInsert,
  TENANT_PERMISSIONS,
  type UnitOfWork,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import type { EventBus } from '@/core/application/event-bus';
import type { ScopedFactory } from '@/core/application/scoped-factory';
import { formatMoney } from '@/core/domain/money';
import { AppLogger } from '@/logger';
import type { LoyaltySettlementService } from '@/loyalty/application/commands';
import type {
  LoyaltyHoldConfirmedPayload,
  LoyaltyHoldFailedPayload,
  LoyaltyIssuerScope,
  MerchantLoyaltyOffsetAppliedPayload,
} from '@/loyalty/domain/loyalty-events';

export class LoyaltySettlementEventHandler {
  private readonly log = new AppLogger('loyalty-events');
  private readonly uow: UnitOfWork;
  private readonly loyaltyServiceFactory: ScopedFactory<LoyaltySettlementService>;
  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    loyaltyServiceFactory: ScopedFactory<LoyaltySettlementService>,
    eventBus: EventBus,
  ) {
    this.uow = uow;
    this.loyaltyServiceFactory = loyaltyServiceFactory;
    this.eventBus = eventBus;
  }

  private openLoyaltyScope(params: {
    readonly userId?: string;
    readonly brandId?: string;
    readonly actorId: string;
    readonly requestId?: string;
  }) {
    return this.loyaltyServiceFactory({
      requestId: params.requestId ?? `event-loyalty-${Date.now()}`,
      actorId: params.userId ?? params.actorId,
      actorSource: params.userId ? 'CUSTOMER' : 'POS_STAFF',
      brandId: params.brandId,
      permissions: params.userId ? CUSTOMER_PERMISSIONS : TENANT_PERMISSIONS,
    });
  }

  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId,
        consumerName: 'LoyaltySettlementEventHandler',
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

  public register(eventBus: EventBus): void {
    eventBus.subscribe('LoyaltyHoldRequested', async (event) => {
      const p = event.payload as {
        readonly orderId: string;
        readonly userId: string;
        readonly brandId: string;
        readonly issuerScope: LoyaltyIssuerScope;
        readonly pointsToHold: number;
        readonly allowLoyaltyRedeem: boolean;
      };

      const scoped = this.openLoyaltyScope({
        userId: p.userId,
        brandId: p.brandId,
        actorId: event.metadata.actorId,
        requestId: event.metadata.requestId,
      });

      try {
        const outcome = await this.uow.transaction(async (tx) => {
          if (!(await this.claimEventOnce(event.eventId, tx))) return null;
          return await scoped.service.holdCheckoutPoints(
            {
              userId: p.userId,
              brandId: p.brandId,
              orderId: p.orderId,
              issuerScope: p.issuerScope,
              pointsToHold: p.pointsToHold,
              allowLoyaltyRedeem: p.allowLoyaltyRedeem,
            },
            event.metadata.actorId,
            tx,
          );
        });
        if (!outcome) return;

        if (!outcome.ok) {
          await this.eventBus.publish([
            {
              eventId: crypto.randomUUID(),
              aggregateId: p.orderId,
              aggregateType: 'LoyaltyWalletAggregate',
              eventType: 'LoyaltyHoldFailed',
              version: 1,
              occurredAt: new Date(),
              payload: {
                orderId: p.orderId,
                userId: p.userId,
                code: outcome.error.code,
                reason: outcome.error.message,
              } satisfies LoyaltyHoldFailedPayload,
              metadata: event.metadata,
            },
          ]);
          return;
        }

        await this.eventBus.publish([
          {
            eventId: crypto.randomUUID(),
            aggregateId: p.orderId,
            aggregateType: 'LoyaltyWalletAggregate',
            eventType: 'LoyaltyHoldConfirmed',
            version: 1,
            occurredAt: new Date(),
            payload: {
              orderId: p.orderId,
              userId: p.userId,
              pointsHeld: outcome.value.pointsHeld,
              discount: formatMoney(outcome.value.discount),
              issuerScope: outcome.value.issuerScope,
            } satisfies LoyaltyHoldConfirmedPayload,
            metadata: event.metadata,
          },
        ]);
        this.log.info`Held ${outcome.value.pointsHeld} loyalty points for order ${p.orderId}`;
      } finally {
        await scoped.dispose();
      }
    });
    eventBus.subscribe('BillingSettlementRecorded', async (event) => {
      const p = event.payload as {
        readonly orderId: string;
        readonly brandId: string;
        readonly customerId?: string;
        readonly subtotal: string;
        readonly allowLoyaltyEarn?: boolean;
      };

      const scoped = this.openLoyaltyScope({
        userId: p.customerId,
        brandId: p.brandId,
        actorId: event.metadata.actorId,
        requestId: event.metadata.requestId,
      });

      try {
        const committed = await this.uow.transaction(async (tx) => {
          if (!(await this.claimEventOnce(event.eventId, tx))) return false;
          if (!p.customerId) return true;
          await scoped.service.settleOrderLoyalty({
            orderId: p.orderId,
            userId: p.customerId,
            brandId: p.brandId,
            netFoodSubtotal: new Decimal(p.subtotal),
            allowLoyaltyEarn: p.allowLoyaltyEarn ?? true,
            actorId: event.metadata.actorId,
            tx,
          });
          return true;
        });
        if (committed && p.customerId) {
          this.log.info`Settled loyalty hold & pending accrual for order ${p.orderId}`;
        }
      } finally {
        await scoped.dispose();
      }
    });

    eventBus.subscribe('OrderCancelledOrRejected', async (event) => {
      const p = event.payload as {
        readonly orderId: string;
        readonly customerId?: string;
        readonly reason: string;
      };

      const scoped = this.openLoyaltyScope({
        userId: p.customerId,
        actorId: event.metadata.actorId,
        requestId: event.metadata.requestId,
      });

      try {
        const committed = await this.uow.transaction(async (tx) => {
          if (!(await this.claimEventOnce(event.eventId, tx))) return false;
          if (!p.customerId) return true;
          await scoped.service.releaseCheckoutHold(
            p.orderId,
            p.customerId,
            p.reason,
            event.metadata.actorId,
            tx,
          );
          return true;
        });
        if (committed && p.customerId) {
          this.log.info`Released held loyalty points for cancelled order ${p.orderId}`;
        }
      } finally {
        await scoped.dispose();
      }
    });

    eventBus.subscribe('MerchantLoyaltyOffsetRequested', async (event) => {
      const p = event.payload as {
        readonly settlementId: string;
        readonly brandId: string;
        readonly maxOffset: string;
        readonly markPaidReference?: string;
      };

      const scoped = this.openLoyaltyScope({
        brandId: p.brandId,
        actorId: event.metadata.actorId,
        requestId: event.metadata.requestId,
      });

      try {
        const offsetRes = await this.uow.transaction(async (tx) => {
          if (!(await this.claimEventOnce(event.eventId, tx))) return null;
          return await scoped.service.redeemMerchantPointsForFeeOffset({
            brandId: p.brandId,
            settlementId: p.settlementId,
            maxOffset: new Decimal(p.maxOffset),
            actorId: event.metadata.actorId,
            tx,
          });
        });
        if (!offsetRes) return;

        await this.eventBus.publish([
          {
            eventId: crypto.randomUUID(),
            aggregateId: p.settlementId,
            aggregateType: 'LoyaltyWalletAggregate',
            eventType: 'MerchantLoyaltyOffsetApplied',
            version: 1,
            occurredAt: new Date(),
            payload: {
              settlementId: p.settlementId,
              brandId: p.brandId,
              pointsRedeemed: offsetRes.pointsRedeemed,
              offset: formatMoney(offsetRes.offset),
              markPaidReference: p.markPaidReference,
            } satisfies MerchantLoyaltyOffsetAppliedPayload,
            metadata: event.metadata,
          },
        ]);
        this.log
          .info`Redeemed ${offsetRes.pointsRedeemed} merchant points for settlement ${p.settlementId}`;
      } finally {
        await scoped.dispose();
      }
    });
  }
}
