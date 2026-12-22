import { ProcessedEventTable, sqlDelete, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { CommandHandler } from '@/core/application/cqrs';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { AppLogger } from '@/logger';
import type { ReleaseCheckoutHoldCommand } from '@/loyalty/application/wallet/release-checkout-hold-command-handler';

export interface OrderCancelledOrRejectedLoyaltyPayload {
  readonly orderId: string;
  readonly customerId?: string;
  readonly reason: string;
}

// Thin event subscriber claiming ProcessedEvent and invoking ReleaseCheckoutHold handler
// TODO(loyalty-arch): Revisit EventHandler -> CommandHandler boundary (e.g., direct inbound ports from Orders/Billing sagas, enriched LoyaltyProgramAggregate/LoyaltyWalletAggregate, and append-only LoyaltyLedgerTable projectors)
export class OrderCancelledOrRejectedLoyaltyEventHandler
  implements EventHandler<OrderCancelledOrRejectedLoyaltyPayload>
{
  public static readonly CONSUMER_NAME = 'OrderCancelledOrRejectedLoyaltyEventHandler';
  private readonly log = new AppLogger('loyalty-order-cancelled');
  private readonly uow: UnitOfWork;
  private readonly releaseHandler: CommandHandler<ReleaseCheckoutHoldCommand, void>;

  constructor(uow: UnitOfWork, releaseHandler: CommandHandler<ReleaseCheckoutHoldCommand, void>) {
    this.uow = uow;
    this.releaseHandler = releaseHandler;
  }

  async execute(event: DomainEvent<OrderCancelledOrRejectedLoyaltyPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      OrderCancelledOrRejectedLoyaltyEventHandler.CONSUMER_NAME,
    );

    const claimed = await this.uow.transaction(async (tx) => {
      const row = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: OrderCancelledOrRejectedLoyaltyEventHandler.CONSUMER_NAME,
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
      const res = await this.releaseHandler.execute({
        orderId: p.orderId,
        userId: p.customerId,
        reason: p.reason,
        actorId: event.metadata.actorId,
      });
      if (!res.ok) {
        throw res.error;
      }
      this.log.info`Released held loyalty points for cancelled order ${p.orderId}`;
    } catch (error) {
      await this.uow.execute(
        sqlDelete(ProcessedEventTable).whereEq(pCols.eventId, claimId).compile(),
      );
      throw error;
    }
  }
}
