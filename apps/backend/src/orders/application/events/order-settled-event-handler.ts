import {
  OrderTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { OrderSettledPayload } from '@/orders/domain/order-events';

// Idempotent read-model EventHandler projecting OrderSettled onto OrderTable
export class OrderSettledEventHandler implements EventHandler<OrderSettledPayload> {
  public static readonly CONSUMER_NAME = 'OrderSettledEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<OrderSettledPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const oCols = OrderTable.cols;
    const claimId = consumerScopedEventId(event.eventId, OrderSettledEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never overwrite settled tip/total or regress rowVersion
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: OrderSettledEventHandler.CONSUMER_NAME,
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
            paymentMethod: p.paymentMethod,
            tipAmount: p.tipAmount,
            totalAmount: p.finalTotal,
            rowVersion: event.version,
            updatedAt: new Date(),
            updatedBy: actorId,
          })
          .whereEq(oCols.id, p.orderId)
          .whereNull(oCols.deletedAt)
          .compile(),
      );
    });
  }
}
