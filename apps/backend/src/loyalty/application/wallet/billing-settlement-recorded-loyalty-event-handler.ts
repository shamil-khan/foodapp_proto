import { ProcessedEventTable, sqlDelete, sqlInsert, type UnitOfWork } from '@foodapp/db';
import Decimal from 'decimal.js';
import type { CommandHandler } from '@/core/application/cqrs';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { AppLogger } from '@/logger';
import type { SettleOrderLoyaltyCommand } from '@/loyalty/application/wallet/settle-order-loyalty-command-handler';

export interface BillingSettlementRecordedLoyaltyPayload {
  readonly orderId: string;
  readonly brandId: string;
  readonly customerId?: string;
  readonly subtotal: string;
  readonly allowLoyaltyEarn?: boolean;
}

// Thin event subscriber claiming ProcessedEvent and invoking SettleOrderLoyalty handler
// TODO(loyalty-arch): Revisit EventHandler -> CommandHandler boundary (e.g., direct inbound ports from Orders/Billing sagas, enriched LoyaltyProgramAggregate/LoyaltyWalletAggregate, and append-only LoyaltyLedgerTable projectors)
export class BillingSettlementRecordedLoyaltyEventHandler
  implements EventHandler<BillingSettlementRecordedLoyaltyPayload>
{
  public static readonly CONSUMER_NAME = 'BillingSettlementRecordedLoyaltyEventHandler';
  private readonly log = new AppLogger('loyalty-billing-settlement');
  private readonly uow: UnitOfWork;
  private readonly settleHandler: CommandHandler<SettleOrderLoyaltyCommand, void>;

  constructor(uow: UnitOfWork, settleHandler: CommandHandler<SettleOrderLoyaltyCommand, void>) {
    this.uow = uow;
    this.settleHandler = settleHandler;
  }

  async execute(event: DomainEvent<BillingSettlementRecordedLoyaltyPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BillingSettlementRecordedLoyaltyEventHandler.CONSUMER_NAME,
    );

    const claimed = await this.uow.transaction(async (tx) => {
      const row = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BillingSettlementRecordedLoyaltyEventHandler.CONSUMER_NAME,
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
    if (!claimed || !p.customerId) return;

    try {
      const res = await this.settleHandler.execute({
        orderId: p.orderId,
        userId: p.customerId,
        brandId: p.brandId,
        netFoodSubtotal: new Decimal(p.subtotal),
        allowLoyaltyEarn: p.allowLoyaltyEarn ?? true,
        actorId: event.metadata.actorId,
      });
      if (!res.ok) {
        throw res.error;
      }
      this.log.info`Settled loyalty hold & pending accrual for order ${p.orderId}`;
    } catch (error) {
      await this.uow.execute(
        sqlDelete(ProcessedEventTable).whereEq(pCols.eventId, claimId).compile(),
      );
      throw error;
    }
  }
}
