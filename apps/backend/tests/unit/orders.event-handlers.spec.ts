import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { InMemoryEventBus } from '@/core/application/event-bus';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { OrderCancelledOrRejectedEventHandler } from '@/orders/application/events/order-cancelled-or-rejected-event-handler';
import { OrderCheckoutSaga } from '@/orders/application/events/order-checkout-saga';
import { OrderNotificationEventHandler } from '@/orders/application/events/order-notification-event-handler';
import { OrderPlacedEventHandler } from '@/orders/application/events/order-placed-event-handler';
import { OrderSettledEventHandler } from '@/orders/application/events/order-settled-event-handler';
import { OrderSettlementSaga } from '@/orders/application/events/order-settlement-saga';
import { OrderTransitionedEventHandler } from '@/orders/application/events/order-transitioned-event-handler';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('orders.event-handlers — Idempotent Read-Model Projections & Sagas', () => {
  it('replays OrderPlaced, OrderTransitioned, and OrderSettled deterministically on OrderAggregate', () => {
    const createdRes = OrderAggregate.createOrder(
      'ord-replay-1',
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        currencyCode: 'GBP',
        customerId: SEED_IDS.CUSTOMER_ALICE,
        orderSource: 'ONLINE_DELIVERY',
        stateMachineCode: 'STANDARD_BRANCH',
        paymentMethod: 'ONLINE_GATEWAY',
        requiresOnlineCapture: true,
        lines: [
          {
            lineId: 'line-1',
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
            itemName: 'Margherita',
            quantity: 1,
            unitPrice: new Decimal('12.00'),
            vatRatePercent: new Decimal('20.00'),
            allergenFlags: [],
            kdsTarget: 'KITCHEN_SCREEN',
            modifiers: [],
          },
        ],
      },
      {
        actorId: SEED_IDS.CUSTOMER_ALICE,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    );
    expect(createdRes.ok).toBe(true);
    if (!createdRes.ok) return;

    createdRes.value.confirmOnlinePaymentCaptured('gw_ref_123', {
      actorId: SEED_IDS.CUSTOMER_ALICE,
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
    });
    createdRes.value.transitionTo(
      'ACCEPTED',
      {},
      {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    );

    const events = createdRes.value.pullDomainEvents();
    const rehydrated = OrderAggregate.empty('ord-replay-1');
    rehydrated.loadFromHistory(events);

    expect(rehydrated.snapshot.status).toBe('ACCEPTED');
    expect(rehydrated.snapshot.isPaid).toBe(true);
    expect(rehydrated.snapshot.gatewayReference).toBe('gw_ref_123');
  });

  it('projects OrderPlaced, OrderTransitioned, OrderSettled, OrderCancelledOrRejected, and Notification once per consumerScopedEventId', async () => {
    const claimed = new Set<string>();
    let sqlWrites = 0;
    let notificationsSent = 0;

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const placedHandler = new OrderPlacedEventHandler(uow);
    const placedEvent = {
      eventId: 'evt-ord-placed-1',
      aggregateId: 'ord-1',
      aggregateType: 'OrderAggregate',
      eventType: 'OrderPlaced',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        currencyCode: 'GBP',
        customerId: SEED_IDS.CUSTOMER_ALICE,
        orderSource: 'ONLINE_DELIVERY' as const,
        initialStatus: 'PLACED' as const,
        stateMachineCode: 'STANDARD_BRANCH' as const,
        paymentMethod: 'ONLINE_GATEWAY' as const,
        occurredAt: new Date().toISOString(),
        items: [
          {
            lineId: 'l-1',
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
            itemName: 'Margherita',
            quantity: 1,
            unitPrice: '12.00',
            vatRatePercent: '20.00',
            vatAmount: '2.40',
            allergenFlags: [],
            kdsTarget: 'KITCHEN_SCREEN' as const,
            modifiers: [],
          },
        ],
        subtotal: '12.00',
        vatTotal: '2.40',
        deliveryFee: '2.99',
        loyaltyPointsHeld: 0,
        loyaltyDiscount: '0.00',
        totalAmount: '17.39',
        allowLoyaltyEarn: true,
        allowLoyaltyRedeem: true,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };
    await placedHandler.execute(placedEvent);
    await placedHandler.execute(placedEvent);
    expect(sqlWrites).toBe(3);

    const transitionedHandler = new OrderTransitionedEventHandler(uow);
    const notificationHandler = new OrderNotificationEventHandler(uow, {
      notifyCustomerOrderStatus: async () => {
        notificationsSent += 1;
      },
    });
    const transEvent = {
      eventId: 'evt-ord-trans-1',
      aggregateId: 'ord-1',
      aggregateType: 'OrderAggregate',
      eventType: 'OrderTransitioned',
      version: 2,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        customerId: SEED_IDS.CUSTOMER_ALICE,
        fromStatus: 'PLACED' as const,
        toStatus: 'ACCEPTED' as const,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await transitionedHandler.execute(transEvent);
    await transitionedHandler.execute(transEvent);
    await notificationHandler.execute(transEvent);
    await notificationHandler.execute(transEvent);
    expect(sqlWrites).toBe(5);
    expect(notificationsSent).toBe(1);

    const settledHandler = new OrderSettledEventHandler(uow);
    const settledEvent = {
      eventId: 'evt-ord-settle-1',
      aggregateId: 'ord-1',
      aggregateType: 'OrderAggregate',
      eventType: 'OrderSettled',
      version: 3,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        currencyCode: 'GBP',
        customerId: SEED_IDS.CUSTOMER_ALICE,
        paymentMethod: 'ONLINE_GATEWAY' as const,
        subtotal: '12.00',
        vatTotal: '2.40',
        deliveryFee: '2.99',
        tipAmount: '0.00',
        loyaltyDiscount: '0.00',
        finalTotal: '17.39',
        allowLoyaltyEarn: true,
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    };
    await settledHandler.execute(settledEvent);
    await settledHandler.execute(settledEvent);
    expect(sqlWrites).toBe(6);

    const cancelledHandler = new OrderCancelledOrRejectedEventHandler(uow);
    const cancelEvent = {
      eventId: 'evt-ord-cancel-1',
      aggregateId: 'ord-1',
      aggregateType: 'OrderAggregate',
      eventType: 'OrderCancelledOrRejected',
      version: 4,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        customerId: SEED_IDS.CUSTOMER_ALICE,
        terminalStatus: 'CANCELLED' as const,
        reason: 'Customer cancelled',
        wasPaid: false,
        refundAmount: '0.00',
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    };
    await cancelledHandler.execute(cancelEvent);
    await cancelledHandler.execute(cancelEvent);
    expect(sqlWrites).toBe(8);
  });

  it('publishes OrderSettlementFinancialsRequested post-commit in OrderSettlementSaga and compensates OrderCheckoutSaga on LoyaltyHoldFailed', async () => {
    const claimed = new Set<string>();
    const emitted: string[] = [];
    const bus = new InMemoryEventBus();
    bus.subscribe('OrderSettlementFinancialsRequested', async () => {
      emitted.push('OrderSettlementFinancialsRequested');
    });

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
    });

    const fakeSagaRepo = {
      findOrCreate: async () => ({
        id: 'saga-1',
        sagaType: 'OrderBillingSettlementSaga',
        correlationId: 'ord-1',
        currentStep: 'REQUEST_DOUBLE_ENTRY_BILLING',
        status: 'RUNNING' as const,
        statePayload: {
          orderId: 'ord-1',
          branchId: SEED_IDS.CLIFTON_BRANCH,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          billingRequested: false,
        },
        lastError: null,
        rowVersion: 1,
      }),
      advanceStep: async () => true,
    } as unknown as PgSagaRepository;

    const settlementSaga = new OrderSettlementSaga(uow, bus, fakeSagaRepo);
    await settlementSaga.onOrderSettled({
      eventId: 'evt-saga-settle-1',
      aggregateId: 'ord-1',
      aggregateType: 'OrderAggregate',
      eventType: 'OrderSettled',
      version: 2,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        currencyCode: 'GBP',
        paymentMethod: 'CARD_TERMINAL',
        subtotal: '10.00',
        vatTotal: '2.00',
        deliveryFee: '0.00',
        tipAmount: '0.00',
        loyaltyDiscount: '0.00',
        finalTotal: '12.00',
        allowLoyaltyEarn: false,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    });
    expect(emitted).toEqual([
      'OrderSettlementFinancialsRequested',
    ]);
    const orderRes = OrderAggregate.createOrder(
      'ord-comp-1',
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        currencyCode: 'GBP',
        customerId: SEED_IDS.CUSTOMER_ALICE,
        orderSource: 'ONLINE_DELIVERY',
        stateMachineCode: 'STANDARD_BRANCH',
        paymentMethod: 'ONLINE_GATEWAY',
        requiresOnlineCapture: false,
        loyaltyPointsHeld: 50,
        lines: [
          {
            lineId: 'l-1',
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
            itemName: 'Margherita',
            quantity: 1,
            unitPrice: new Decimal('12.00'),
            vatRatePercent: new Decimal('20.00'),
            allergenFlags: [],
            kdsTarget: 'KITCHEN_SCREEN',
            modifiers: [],
          },
        ],
      },
      {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    );
    expect(orderRes.ok).toBe(true);
    if (!orderRes.ok) return;
    orderRes.value.pullDomainEvents();
    let committedStatus = '';
    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => orderRes.value as never,
    };
    const fakeCommitter: DomainEventCommitter = {
      commit: async (agg) => {
        committedStatus = (agg as unknown as OrderAggregate).snapshot.status;
      },
    };
    const checkoutSaga = new OrderCheckoutSaga(
      uow,
      bus,
      fakeSagaRepo,
      fakeRehydrator,
      fakeCommitter,
    );
    await checkoutSaga.onLoyaltyHoldFailed({
      eventId: 'evt-hold-fail-1',
      aggregateId: 'ord-comp-1',
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'LoyaltyHoldFailed',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-comp-1',
        userId: SEED_IDS.CUSTOMER_ALICE,
        code: 'INSUFFICIENT_POINTS',
        reason: 'Insufficient balance',
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    });
    expect(committedStatus).toBe('CANCELLED');
  });

  it('advances OrderCheckoutSaga to COMPLETED on LoyaltyHoldConfirmed and records FAILED step when OrderSettlementSaga publish throws', async () => {
    const claimed = new Set<string>();
    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
    });

    const recordedSteps: string[] = [];
    const fakeSagaRepo = {
      findOrCreate: async () => ({
        id: 'saga-edge-1',
        sagaType: 'Saga',
        correlationId: 'ord-edge-1',
        currentStep: 'INIT',
        status: 'RUNNING' as const,
        statePayload: {
          orderId: 'ord-edge-1',
          branchId: SEED_IDS.CLIFTON_BRANCH,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          pointsRequested: 50,
          loyaltyStatus: 'REQUESTED',
          billingRequested: false,
        },
        lastError: null,
        rowVersion: 1,
      }),
      advanceStep: async (
        _id: string,
        _ver: number,
        nextStep: string,
        status: string,
        _payload: unknown,
        _actorId: string,
        lastError: string | null,
      ) => {
        recordedSteps.push(`${nextStep}:${status}:${lastError ?? 'none'}`);
        return true;
      },
    } as unknown as PgSagaRepository;

    const checkoutSaga = new OrderCheckoutSaga(
      uow,
      new InMemoryEventBus(),
      fakeSagaRepo,
      {
        rehydrate: async () => null,
      },
      {
        commit: async () => {},
      },
    );

    await checkoutSaga.onLoyaltyHoldConfirmed({
      eventId: 'evt-confirm-edge-1',
      aggregateId: 'ord-edge-1',
      aggregateType: 'LoyaltyWalletAggregate',
      eventType: 'LoyaltyHoldConfirmed',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-edge-1',
        userId: SEED_IDS.CUSTOMER_ALICE,
        pointsHeld: 50,
        discount: '0.50',
        issuerScope: 'PLATFORM',
      },
      metadata: {
        actorId: SEED_IDS.CUSTOMER_ALICE,
      },
    });
    expect(recordedSteps).toContain('COMPLETED:COMPLETED:none');

    const failingBus = {
      subscribe: () => {},
      unsubscribe: () => {},
      publish: async () => {
        throw new Error('Broker unavailable');
      },
    };
    const settlementSaga = new OrderSettlementSaga(uow, failingBus, fakeSagaRepo);

    await expect(
      settlementSaga.onOrderSettled({
        eventId: 'evt-settle-edge-1',
        aggregateId: 'ord-edge-1',
        aggregateType: 'OrderAggregate',
        eventType: 'OrderSettled',
        version: 2,
        occurredAt: new Date(),
        payload: {
          orderId: 'ord-edge-1',
          branchId: SEED_IDS.CLIFTON_BRANCH,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          currencyCode: 'GBP',
          paymentMethod: 'CARD_TERMINAL',
          subtotal: '10.00',
          vatTotal: '2.00',
          deliveryFee: '0.00',
          tipAmount: '0.00',
          loyaltyDiscount: '0.00',
          finalTotal: '12.00',
          allowLoyaltyEarn: false,
        },
        metadata: {
          actorId: SEED_IDS.TOM_STAFF,
        },
      }),
    ).rejects.toThrow('Broker unavailable');

    expect(recordedSteps).toContain('BILLING_REQUEST_FAILED:FAILED:Broker unavailable');
  });
});
