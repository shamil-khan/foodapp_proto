import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { Result } from '@/core/domain/result';
import { RedisCartService } from '@/orders/application/cart-service';
import { OrderCheckoutSaga } from '@/orders/application/events/order-checkout-saga';
import {
  type CheckoutOrderCommand,
  CheckoutOrderCommandHandler,
  type CheckoutOrderResultDto,
} from '@/orders/application/storefront/checkout-order-command-handler';
import {
  type CustomerOrderSummaryDto,
  type ListCustomerOrdersQuery,
  ListCustomerOrdersQueryHandler,
} from '@/orders/application/storefront/list-customer-orders-query-handler';
import {
  type PreviewOrderCommand,
  PreviewOrderCommandHandler,
  type PreviewOrderQuoteDto,
} from '@/orders/application/storefront/preview-order-command-handler';
import type {
  LoyaltyHoldConfirmedEvent,
  LoyaltyHoldFailedEvent,
  OrderPlacedEvent,
} from '@/orders/domain/order-events';
import { DeterministicOrderGatewayAdapter } from '@/orders/infrastructure/mocks/deterministic-order-gateway';
import { OrderLookupAdapter } from '@/orders/infrastructure/order-lookup-adapter';
import { OrderStorefrontController } from '@/orders/services/order-storefront-controller';

// Type-safe CQRS contract declarations for storefront cart, preview, checkout & customer order history
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    PreviewOrder: CommandSpec<PreviewOrderCommand, Result<PreviewOrderQuoteDto>>;
    CheckoutOrder: CommandSpec<CheckoutOrderCommand, Result<CheckoutOrderResultDto>>;
  }

  interface AppQueryMap {
    ListCustomerOrders: QuerySpec<ListCustomerOrdersQuery, CustomerOrderSummaryDto[]>;
  }
}

export const ORDERS_STOREFRONT_TOKENS = {
  LOOKUP_ADAPTER: 'orderLookupAdapter',
  CART_SERVICE: 'cartService',
  GATEWAY: 'orderGateway',
  CHECKOUT_SAGA: 'orderCheckoutSaga',
  PREVIEW_ORDER_HANDLER: 'previewOrderCommandHandler',
  CHECKOUT_ORDER_HANDLER: 'checkoutOrderCommandHandler',
  LIST_CUSTOMER_ORDERS_HANDLER: 'listCustomerOrdersQueryHandler',
  STOREFRONT_CONTROLLER: 'orderStorefrontController',
} as const;

export type OrdersStorefrontProvides = {
  orderLookupAdapter: Spec<OrderLookupAdapter, 'singleton'>;
  cartService: Spec<RedisCartService, 'singleton'>;
  orderGateway: Spec<DeterministicOrderGatewayAdapter, 'singleton'>;
  orderCheckoutSaga: Spec<OrderCheckoutSaga, 'singleton'>;
  previewOrderCommandHandler: Spec<PreviewOrderCommandHandler, 'singleton'>;
  checkoutOrderCommandHandler: WithRequirements<
    Spec<CheckoutOrderCommandHandler, 'scoped'>,
    'request'
  >;
  listCustomerOrdersQueryHandler: WithRequirements<
    Spec<ListCustomerOrdersQueryHandler, 'scoped'>,
    'request'
  >;
  orderStorefrontController: WithRequirements<
    Spec<OrderStorefrontController, 'scoped'>,
    'log' | 'request'
  >;
};

// Registers shared OrderLookupAdapter, RedisCartService, payment gateway, checkout saga & storefront handlers
export function registerOrdersStorefrontBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & OrdersStorefrontProvides> {
  return container
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.LOOKUP_ADAPTER,
      OrderLookupAdapter,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.CART_SERVICE,
      RedisCartService,
      [
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.GATEWAY,
      DeterministicOrderGatewayAdapter,
      [],
      'singleton',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.CHECKOUT_SAGA,
      OrderCheckoutSaga,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
        CORE_TOKENS.SAGA_REPO,
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.PREVIEW_ORDER_HANDLER,
      PreviewOrderCommandHandler,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.CHECKOUT_ORDER_HANDLER,
      CheckoutOrderCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        ORDERS_STOREFRONT_TOKENS.LOOKUP_ADAPTER,
        ORDERS_STOREFRONT_TOKENS.CART_SERVICE,
        ORDERS_STOREFRONT_TOKENS.GATEWAY,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.LIST_CUSTOMER_ORDERS_HANDLER,
      ListCustomerOrdersQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER,
      OrderStorefrontController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        ORDERS_STOREFRONT_TOKENS.CART_SERVICE,
        CORE_TOKENS.EVENT_BUS,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires storefront preview & checkout commands onto CommandBus
export function registerOrdersStorefrontCommands(
  c: ContextResolver<InferContextResolved<OrdersStorefrontProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('PreviewOrder', c.get(ORDERS_STOREFRONT_TOKENS.PREVIEW_ORDER_HANDLER));
  commandBus.register('CheckoutOrder', c.get(ORDERS_STOREFRONT_TOKENS.CHECKOUT_ORDER_HANDLER));
}

// Wires customer order history query onto QueryBus
export function registerOrdersStorefrontQueries(
  c: ContextResolver<InferContextResolved<OrdersStorefrontProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'ListCustomerOrders',
    c.get(ORDERS_STOREFRONT_TOKENS.LIST_CUSTOMER_ORDERS_HANDLER),
  );
}

// Subscribes OrderCheckoutSaga listeners onto EventBus
export function registerOrdersStorefrontSubscribers(
  scope: ContextResolver<InferContextResolved<OrdersStorefrontProvides>>,
  bus: InMemoryEventBus,
): void {
  const checkoutSaga = scope.get(ORDERS_STOREFRONT_TOKENS.CHECKOUT_SAGA);
  bus.subscribe('OrderPlaced', (event) => checkoutSaga.onOrderPlaced(event as OrderPlacedEvent));
  bus.subscribe('LoyaltyHoldConfirmed', (event) =>
    checkoutSaga.onLoyaltyHoldConfirmed(event as LoyaltyHoldConfirmedEvent),
  );
  bus.subscribe('LoyaltyHoldFailed', (event) =>
    checkoutSaga.onLoyaltyHoldFailed(event as LoyaltyHoldFailedEvent),
  );
}
