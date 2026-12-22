import * as crypto from 'node:crypto';
import { ProcessedEventTable, sqlDelete, sqlInsert, type UnitOfWork } from '@foodapp/db';
import Decimal from 'decimal.js';
import type { CommandHandler } from '@/core/application/cqrs';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { formatMoney } from '@/core/domain/money';
import { AppLogger } from '@/logger';
import type {
  RedeemMerchantPointsForFeeOffsetCommand,
  RedeemMerchantPointsOffsetResultDto,
} from '@/loyalty/application/wallet/redeem-merchant-points-offset-command-handler';
import type { MerchantLoyaltyOffsetAppliedPayload } from '@/loyalty/domain/loyalty-events';

export interface MerchantLoyaltyOffsetRequestedPayload {
  readonly settlementId: string;
  readonly brandId: string;
  readonly maxOffset: string;
  readonly markPaidReference?: string;
}

// Thin event subscriber claiming ProcessedEvent, invoking RedeemMerchantPointsForFeeOffset handler, and publishing offset event
// TODO(loyalty-arch): Revisit EventHandler -> CommandHandler boundary (e.g., direct inbound ports from Orders/Billing sagas, enriched LoyaltyProgramAggregate/LoyaltyWalletAggregate, and append-only LoyaltyLedgerTable projectors)
export class MerchantLoyaltyOffsetRequestedEventHandler
  implements EventHandler<MerchantLoyaltyOffsetRequestedPayload>
{
  public static readonly CONSUMER_NAME = 'MerchantLoyaltyOffsetRequestedEventHandler';
  private readonly log = new AppLogger('loyalty-merchant-offset');
  private readonly uow: UnitOfWork;
  private readonly redeemOffsetHandler: CommandHandler<
    RedeemMerchantPointsForFeeOffsetCommand,
    RedeemMerchantPointsOffsetResultDto
  >;

  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    redeemOffsetHandler: CommandHandler<
      RedeemMerchantPointsForFeeOffsetCommand,
      RedeemMerchantPointsOffsetResultDto
    >,
    eventBus: EventBus,
  ) {
    this.uow = uow;
    this.redeemOffsetHandler = redeemOffsetHandler;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<MerchantLoyaltyOffsetRequestedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      MerchantLoyaltyOffsetRequestedEventHandler.CONSUMER_NAME,
    );

    const claimed = await this.uow.transaction(async (tx) => {
      const row = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: MerchantLoyaltyOffsetRequestedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      return Boolean(row);
    });
    if (!claimed) return;

    try {
      const offsetRes = await this.redeemOffsetHandler.execute({
        brandId: p.brandId,
        settlementId: p.settlementId,
        maxOffset: new Decimal(p.maxOffset),
        actorId: event.metadata.actorId,
      });
      if (!offsetRes.ok) {
        throw offsetRes.error;
      }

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
            pointsRedeemed: offsetRes.value.pointsRedeemed,
            offset: formatMoney(offsetRes.value.offset),
            markPaidReference: p.markPaidReference,
          } satisfies MerchantLoyaltyOffsetAppliedPayload,
          metadata: event.metadata,
        },
      ]);
      this.log
        .info`Redeemed ${offsetRes.value.pointsRedeemed} merchant points for settlement ${p.settlementId}`;
    } catch (error) {
      await this.uow.execute(
        sqlDelete(ProcessedEventTable).whereEq(pCols.eventId, claimId).compile(),
      );
      throw error;
    }
  }
}
