import {
  OrderMilestoneLogTable,
  OrderTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { OrderCancelledOrRejectedPayload } from '@/orders/domain/order-events';

// Idempotent read-model EventHandler projecting OrderCancelledOrRejected onto OrderTable & OrderMilestoneLogTable
export class OrderCancelledOrRejectedEventHandler
  implements EventHandler<OrderCancelledOrRejectedPayload>
{
  public static readonly CONSUMER_NAME = 'OrderCancelledOrRejectedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<OrderCancelledOrRejectedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const oCols = OrderTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      OrderCancelledOrRejectedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never duplicate terminal milestone logs
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: OrderCancelledOrRejectedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      await tx.execute(
        sqlUpdate(OrderTable)
          .set({
            status: p.terminalStatus,
            rowVersion: event.version,
            updatedAt: new Date(),
            updatedBy: actorId,
          })
          .whereEq(oCols.id, p.orderId)
          .whereNull(oCols.deletedAt)
          .compile(),
      );

      await tx.execute(
        sqlInsert(OrderMilestoneLogTable)
          .values({
            orderId: p.orderId,
            milestone: 'CANCELLED',
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
