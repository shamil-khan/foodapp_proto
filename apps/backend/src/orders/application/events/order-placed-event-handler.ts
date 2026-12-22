import {
  OrderLineItemTable,
  OrderMilestoneLogTable,
  OrderTable,
  ProcessedEventTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { OrderPlacedPayload, OrderStatus } from '@/orders/domain/order-events';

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

// Idempotent read-model EventHandler projecting OrderPlaced onto Order, OrderLineItem, and OrderMilestoneLog
export class OrderPlacedEventHandler implements EventHandler<OrderPlacedPayload> {
  public static readonly CONSUMER_NAME = 'OrderPlacedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<OrderPlacedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, OrderPlacedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never double-insert Order or OrderLineItem rows
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: OrderPlacedEventHandler.CONSUMER_NAME,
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
        sqlInsert(OrderTable)
          .values({
            id: p.orderId,
            branchId: p.branchId,
            currencyCode: p.currencyCode,
            customerId: p.customerId ?? null,
            diningTableId: p.diningTableId ?? null,
            orderSource: p.orderSource,
            paymentMethod: p.paymentMethod,
            status: p.initialStatus,
            stateMachineCode: p.stateMachineCode,
            idempotencyKey: p.idempotencyKey ?? null,
            posTerminalId: p.posTerminalId ?? null,
            posReceiptNumber: p.posReceiptNumber ?? null,
            occurredAt: new Date(p.occurredAt),
            syncedAt: p.syncedAt ? new Date(p.syncedAt) : null,
            subtotal: p.subtotal,
            vatTotal: p.vatTotal,
            deliveryFee: p.deliveryFee,
            tipAmount: '0.00',
            totalAmount: p.totalAmount,
            loyaltyPointsHeld: p.loyaltyPointsHeld,
            loyaltyWalletScope: p.loyaltyWalletScope ?? null,
            loyaltyDiscount: p.loyaltyDiscount,
            allowLoyaltyEarn: p.allowLoyaltyEarn,
            allowLoyaltyRedeem: p.allowLoyaltyRedeem,
            rowVersion: event.version,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );

      for (const item of p.items) {
        await tx.execute(
          sqlInsert(OrderLineItemTable)
            .values({
              orderId: p.orderId,
              menuItemId: item.menuItemId,
              itemName: item.itemName,
              frozenPrice: item.unitPrice,
              quantity: item.quantity,
              vatRateSnapshot: item.vatRatePercent,
              vatAmountSnapshot: item.vatAmount,
              allergenFlagsSnapshot: Array.from(item.allergenFlags),
              modifiersSnapshot: item.modifiers as unknown as Record<string, unknown>,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
      }

      await tx.execute(
        sqlInsert(OrderMilestoneLogTable)
          .values({
            orderId: p.orderId,
            milestone: mapStatusToLegacyMilestone(p.initialStatus),
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
