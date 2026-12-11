import {
  type DbExecutor,
  OrderLineItemTable,
  OrderMilestoneLogTable,
  OrderTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { RequestContext } from '@/core/application/authorization';
import type { EventBus } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { PgEventStore } from '@/core/infrastructure/pg-event-store';
import { ScopedRepository } from '@/core/infrastructure/scoped-repository';
import { OrderAggregate, type OrderAggregateState } from '@/orders/domain/order-aggregate';
import type {
  OrderCancelledOrRejectedPayload,
  OrderPlacedPayload,
  OrderSettledPayload,
  OrderStatus,
  OrderTransitionedPayload,
} from '@/orders/domain/order-events';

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

/**
 * Event-sourced repository for OrderAggregate.
 * Rehydrates state from PgEventStore mementos + event streams, enforces tenant/customer
 * read isolation, projects read models in one transaction, and publishes events post-commit.
 */
export class OrderRepository extends ScopedRepository {
  private readonly uow: UnitOfWork;
  private readonly eventStore: PgEventStore;
  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    eventStore: PgEventStore,
    eventBus: EventBus,
    request: RequestContext,
  ) {
    super(request);
    this.uow = uow;
    this.eventStore = eventStore;
    this.eventBus = eventBus;
  }

  private assertAggregateAccess(state: OrderAggregateState): void {
    if (this.request.actorSource === 'SYSTEM_CRON') return;
    if (this.request.actorSource === 'CUSTOMER') {
      this.resolveUserScope(state.customerId ?? '');
      return;
    }
    this.resolveBranchScope(state.branchId);
  }

  /**
   * Loads an OrderAggregate by replaying its event stream from the latest memento,
   * unless `options.bypassTenantScope` is explicitly set (e.g., HMAC-authenticated webhooks).
   */
  async findById(
    orderId: string,
    options: {
      readonly bypassTenantScope?: boolean;
    } = {},
  ): Promise<OrderAggregate | null> {
    const { events, memento } = await this.eventStore.loadStream<OrderAggregateState>(orderId);
    if (!memento && events.length === 0) {
      return null;
    }

    const agg = OrderAggregate.empty(orderId);
    agg.loadFromHistory(events, memento);

    if (!options.bypassTenantScope) {
      this.assertAggregateAccess(agg.snapshot);
    }
    return agg;
  }

  async findByBranchIdempotencyKey(
    branchId: string,
    idempotencyKey: string,
  ): Promise<string | null> {
    this.resolveBranchScope(branchId);

    const oCols = OrderTable.cols;
    const q = sqlSelect(OrderTable)
      .select([
        oCols.id,
      ])
      .whereEq(oCols.branchId, branchId)
      .whereEq(oCols.idempotencyKey, idempotencyKey)
      .activeOnly()
      .take(1)
      .compile();

    const row = await this.uow.queryOne(q);
    return row?.id ?? null;
  }

  private async projectOrderPlaced(tx: DbExecutor, event: DomainEvent<unknown>): Promise<void> {
    const actorId = event.metadata.actorId;
    const p = event.payload as OrderPlacedPayload;

    const insOrder = sqlInsert(OrderTable)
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
      .compile();

    await tx.execute(insOrder);

    for (const item of p.items) {
      const insLine = sqlInsert(OrderLineItemTable)
        .values({
          orderId: p.orderId,
          menuItemId: item.menuItemId,
          itemName: item.itemName,
          frozenPrice: item.unitPrice,
          quantity: item.quantity,
          vatRateSnapshot: item.vatRatePercent,
          vatAmountSnapshot: item.vatAmount,
          allergenFlagsSnapshot: [
            ...item.allergenFlags,
          ],
          modifiersSnapshot: item.modifiers as unknown as Record<string, unknown>,
          createdBy: actorId,
          updatedBy: actorId,
        })
        .compile();

      await tx.execute(insLine);
    }

    const insLog = sqlInsert(OrderMilestoneLogTable)
      .values({
        orderId: p.orderId,
        milestone: mapStatusToLegacyMilestone(p.initialStatus),
        createdBy: actorId,
        updatedBy: actorId,
      })
      .compile();

    await tx.execute(insLog);
  }

  private async projectOrderTransitioned(
    tx: DbExecutor,
    event: DomainEvent<unknown>,
  ): Promise<void> {
    const actorId = event.metadata.actorId;
    const p = event.payload as OrderTransitionedPayload;
    const oCols = OrderTable.cols;

    const upd = sqlUpdate(OrderTable)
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
      .compile();

    await tx.execute(upd);

    const logIns = sqlInsert(OrderMilestoneLogTable)
      .values({
        orderId: p.orderId,
        milestone: mapStatusToLegacyMilestone(p.toStatus),
        createdBy: actorId,
        updatedBy: actorId,
      })
      .compile();

    await tx.execute(logIns);
  }

  private async projectOrderSettled(tx: DbExecutor, event: DomainEvent<unknown>): Promise<void> {
    const actorId = event.metadata.actorId;
    const p = event.payload as OrderSettledPayload;
    const oCols = OrderTable.cols;

    const upd = sqlUpdate(OrderTable)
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
      .compile();

    await tx.execute(upd);
  }

  private async projectOrderCancelled(tx: DbExecutor, event: DomainEvent<unknown>): Promise<void> {
    const actorId = event.metadata.actorId;
    const p = event.payload as OrderCancelledOrRejectedPayload;
    const oCols = OrderTable.cols;

    const upd = sqlUpdate(OrderTable)
      .set({
        status: p.terminalStatus,
        rowVersion: event.version,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .whereEq(oCols.id, p.orderId)
      .whereNull(oCols.deletedAt)
      .compile();

    await tx.execute(upd);

    const logIns = sqlInsert(OrderMilestoneLogTable)
      .values({
        orderId: p.orderId,
        milestone: 'CANCELLED',
        createdBy: actorId,
        updatedBy: actorId,
      })
      .compile();

    await tx.execute(logIns);
  }

  async save(aggregate: OrderAggregate): Promise<void> {
    const events = aggregate.pullDomainEvents();
    if (events.length === 0) return;

    const memento = aggregate.shouldTakeMemento() ? aggregate.createMemento() : undefined;

    // Atomically append domain events, snapshot memento, and update CQRS read projections
    await this.uow.transaction(async (tx) => {
      await this.eventStore.appendEvents(events, memento, tx);

      for (const event of events) {
        if (event.eventType === 'OrderPlaced') {
          await this.projectOrderPlaced(tx, event);
        } else if (event.eventType === 'OrderTransitioned') {
          await this.projectOrderTransitioned(tx, event);
        } else if (event.eventType === 'OrderSettled') {
          await this.projectOrderSettled(tx, event);
        } else if (event.eventType === 'OrderCancelledOrRejected') {
          await this.projectOrderCancelled(tx, event);
        }
      }
    });

    // Publish events strictly post-commit so subscribers & Sagas observe durable state
    await this.eventBus.publish(events);
  }
}
