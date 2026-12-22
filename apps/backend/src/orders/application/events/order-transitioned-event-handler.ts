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
import type { OrderStatus, OrderTransitionedPayload } from '@/orders/domain/order-events';

// Maps aggregate order status to legacy OrderMilestoneLog enum values
function mapStatusToLegacyMilestone(status: OrderStatus): string {
  switch (status) {
    case 'ACCEPTED':
      return 'BRANCH_ACCEPTED';
    case 'PREPARING':
    case 'PACKING':
      return 'FOOD_PREPARING';
    case 'READY_FOR_PICKUP':
      return 'READY_FOR_COLLECTION';
    case 'OUT_FOR_DELIVERY':
      return 'EN_ROUTE';
    case 'COMPLETED':
      return 'DELIVERED';
    case 'CANCELLED':
    case 'REJECTED':
      return 'CANCELLED';
    default:
      return 'PLACED';
  }
}

// Idempotent read-model EventHandler projecting OrderTransitioned onto OrderTable & OrderMilestoneLogTable
export class OrderTransitionedEventHandler implements EventHandler<OrderTransitionedPayload> {
  public static readonly CONSUMER_NAME = 'OrderTransitionedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<OrderTransitionedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const oCols = OrderTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      OrderTransitionedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never duplicate milestone logs or regress rowVersion
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: OrderTransitionedEventHandler.CONSUMER_NAME,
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
            status: p.toStatus,
            deliveryProviderCode: p.deliveryProviderCode,
            externalDeliveryId: p.externalDeliveryId,
            providerPayloadSnapshot: p.providerPayloadSnapshot,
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
            milestone: mapStatusToLegacyMilestone(p.toStatus),
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
