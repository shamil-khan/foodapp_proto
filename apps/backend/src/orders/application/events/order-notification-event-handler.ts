import { ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { NotificationPort } from '@/orders/application/notification-port';
import type { OrderTransitionedPayload } from '@/orders/domain/order-events';

// Idempotent side-effect EventHandler dispatching customer push notifications on OrderTransitioned
export class OrderNotificationEventHandler implements EventHandler<OrderTransitionedPayload> {
  public static readonly CONSUMER_NAME = 'OrderNotificationEventHandler';
  private readonly uow: UnitOfWork;
  private readonly notifier: NotificationPort;

  constructor(uow: UnitOfWork, notifier: NotificationPort) {
    this.uow = uow;
    this.notifier = notifier;
  }

  async execute(event: DomainEvent<OrderTransitionedPayload>): Promise<void> {
    const p = event.payload;
    if (!p.customerId) return;

    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      OrderNotificationEventHandler.CONSUMER_NAME,
    );

    // Claim consumer-scoped event ID before invoking external push notification port
    const claimed = await this.uow.transaction(async (tx) => {
      const row = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: OrderNotificationEventHandler.CONSUMER_NAME,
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

    await this.notifier.notifyCustomerOrderStatus({
      userId: p.customerId,
      orderId: p.orderId,
      branchId: p.branchId,
      status: p.toStatus,
      title: `Order ${p.toStatus.replaceAll('_', ' ')}`,
      body: `Your order status is now ${p.toStatus}.`,
      deepLink: `foodapp://orders/${p.orderId}`,
      occurredAt: event.occurredAt.toISOString(),
    });
  }
}
