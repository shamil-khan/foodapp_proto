import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import {
  type ProcessDeliveryWebhookCommand,
  ProcessDeliveryWebhookCommandHandler,
  type ProcessDeliveryWebhookResultDto,
} from '@/orders/application/delivery/process-delivery-webhook-command-handler';
import { OrderCancelledOrRejectedEventHandler } from '@/orders/application/events/order-cancelled-or-rejected-event-handler';
import { OrderNotificationEventHandler } from '@/orders/application/events/order-notification-event-handler';
import { OrderPlacedEventHandler } from '@/orders/application/events/order-placed-event-handler';
import { OrderSettledEventHandler } from '@/orders/application/events/order-settled-event-handler';
import { OrderSettlementSaga } from '@/orders/application/events/order-settlement-saga';
import { OrderTransitionedEventHandler } from '@/orders/application/events/order-transitioned-event-handler';
import { ORDERS_POS_TOKENS, type OrdersPosProvides } from '@/orders/di/slices/orders-pos-slice';
import type {
  OrderCancelledOrRejectedPayload,
  OrderPlacedPayload,
  OrderSettledEvent,
  OrderSettledPayload,
  OrderTransitionedPayload,
} from '@/orders/domain/order-events';
import { ConsoleCaptureNotifier } from '@/orders/infrastructure/mocks/console-capture-notifier';

// Type-safe CQRS contract declaration for inbound 3PL courier webhooks
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    ProcessDeliveryWebhook: CommandSpec<
      ProcessDeliveryWebhookCommand,
      Result<ProcessDeliveryWebhookResultDto>
    >;
  }
}

const ORDERS_FULFILLMENT_TOKENS = {
  NOTIFIER: 'notifier',
  ORDER_SAGA: 'orderSaga',
  ORDER_PLACED_EVENT_HANDLER: 'orderPlacedEventHandler',
  ORDER_TRANSITIONED_EVENT_HANDLER: 'orderTransitionedEventHandler',
  ORDER_SETTLED_EVENT_HANDLER: 'orderSettledEventHandler',
  ORDER_CANCELLED_EVENT_HANDLER: 'orderCancelledOrRejectedEventHandler',
  ORDER_NOTIFICATION_EVENT_HANDLER: 'orderNotificationEventHandler',
  PROCESS_DELIVERY_WEBHOOK_HANDLER: 'processDeliveryWebhookCommandHandler',
} as const;

export type OrdersFulfillmentProvides = {
  notifier: Spec<ConsoleCaptureNotifier, 'singleton'>;
  orderSaga: Spec<OrderSettlementSaga, 'singleton'>;
  orderPlacedEventHandler: Spec<OrderPlacedEventHandler, 'singleton'>;
  orderTransitionedEventHandler: Spec<OrderTransitionedEventHandler, 'singleton'>;
  orderSettledEventHandler: Spec<OrderSettledEventHandler, 'singleton'>;
  orderCancelledOrRejectedEventHandler: Spec<OrderCancelledOrRejectedEventHandler, 'singleton'>;
  orderNotificationEventHandler: Spec<OrderNotificationEventHandler, 'singleton'>;
  processDeliveryWebhookCommandHandler: WithRequirements<
    Spec<ProcessDeliveryWebhookCommandHandler, 'scoped'>,
    'request'
  >;
};

// Registers read-model EventHandlers, push notifier, OrderSettlementSaga, webhook handler & OrderPosController
export function registerOrdersFulfillmentBindings(
  container: Container<CoreWithBusDeps & OrdersPosProvides>,
): Container<CoreWithBusDeps & OrdersPosProvides & OrdersFulfillmentProvides> {
  return container
    .registerClass(ORDERS_FULFILLMENT_TOKENS.NOTIFIER, ConsoleCaptureNotifier, [], 'singleton')
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.ORDER_SAGA,
      OrderSettlementSaga,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
        CORE_TOKENS.SAGA_REPO,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.ORDER_PLACED_EVENT_HANDLER,
      OrderPlacedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.ORDER_TRANSITIONED_EVENT_HANDLER,
      OrderTransitionedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.ORDER_SETTLED_EVENT_HANDLER,
      OrderSettledEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.ORDER_CANCELLED_EVENT_HANDLER,
      OrderCancelledOrRejectedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.ORDER_NOTIFICATION_EVENT_HANDLER,
      OrderNotificationEventHandler,
      [
        CORE_TOKENS.UOW,
        ORDERS_FULFILLMENT_TOKENS.NOTIFIER,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_FULFILLMENT_TOKENS.PROCESS_DELIVERY_WEBHOOK_HANDLER,
      ProcessDeliveryWebhookCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        ORDERS_POS_TOKENS.DELIVERY_PROVIDER,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires 3PL delivery webhook command onto CommandBus
export function registerOrdersFulfillmentCommands(
  c: ContextResolver<InferContextResolved<OrdersFulfillmentProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'ProcessDeliveryWebhook',
    c.get(ORDERS_FULFILLMENT_TOKENS.PROCESS_DELIVERY_WEBHOOK_HANDLER),
  );
}

// Subscribes read-model EventHandlers, OrderNotificationEventHandler & OrderSettlementSaga on EventBus
export function registerOrdersFulfillmentSubscribers(
  scope: ContextResolver<InferContextResolved<OrdersFulfillmentProvides>>,
  bus: InMemoryEventBus,
): void {
  const placedHandler = scope.get(ORDERS_FULFILLMENT_TOKENS.ORDER_PLACED_EVENT_HANDLER);
  const transitionedHandler = scope.get(ORDERS_FULFILLMENT_TOKENS.ORDER_TRANSITIONED_EVENT_HANDLER);
  const settledHandler = scope.get(ORDERS_FULFILLMENT_TOKENS.ORDER_SETTLED_EVENT_HANDLER);
  const cancelledHandler = scope.get(ORDERS_FULFILLMENT_TOKENS.ORDER_CANCELLED_EVENT_HANDLER);
  const notificationHandler = scope.get(ORDERS_FULFILLMENT_TOKENS.ORDER_NOTIFICATION_EVENT_HANDLER);
  const settlementSaga = scope.get(ORDERS_FULFILLMENT_TOKENS.ORDER_SAGA);

  bus.subscribe('OrderPlaced', (event) =>
    placedHandler.execute(event as DomainEvent<OrderPlacedPayload>),
  );
  bus.subscribe('OrderTransitioned', async (event) => {
    const typed = event as DomainEvent<OrderTransitionedPayload>;
    await transitionedHandler.execute(typed);
    await notificationHandler.execute(typed);
  });
  bus.subscribe('OrderSettled', async (event) => {
    await settledHandler.execute(event as DomainEvent<OrderSettledPayload>);
    await settlementSaga.onOrderSettled(event as OrderSettledEvent);
  });
  bus.subscribe('OrderCancelledOrRejected', (event) =>
    cancelledHandler.execute(event as DomainEvent<OrderCancelledOrRejectedPayload>),
  );
}
