import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';
import { RedisCartService } from '@/orders/application/cart-service';
import {
  CheckoutOrderHandler,
  PlacePosOrderHandler,
  PreviewOrderHandler,
  SettlePosOrderHandler,
  TransitionOrderStatusHandler,
} from '@/orders/application/commands';
import { OrderCheckoutSaga } from '@/orders/application/order-checkout-saga';
import { OrderSettlementSaga } from '@/orders/application/order-saga';
import { SyncPosOrdersHandler } from '@/orders/application/pos-sync-command';
import {
  GetOrderByIdHandler,
  GetOrderEventsSinceHandler,
  GetRestaurantOrdersHandler,
  ListCustomerOrdersHandler,
} from '@/orders/application/queries';
import { ConsoleCaptureNotifier } from '@/orders/infrastructure/mocks/console-capture-notifier';
import { DeterministicOrderGatewayAdapter } from '@/orders/infrastructure/mocks/deterministic-order-gateway';
import { SimulatedUkCourierAdapter } from '@/orders/infrastructure/mocks/simulated-uk-courier';
import { OrderRepository } from '@/orders/infrastructure/order-repository';
import { OrderController } from '@/orders/services/order-controller';
import {
  createPosOrderRoutes,
  createStorefrontOrderRoutes,
  deliveryWebhookRoutes,
} from '@/orders/services/order-routes';

const ORDERS_TOKENS = {
  REPO: 'orderRepo',
  CART_SERVICE: 'cartService',
  GATEWAY: 'orderGateway',
  DELIVERY_PROVIDER: 'deliveryProvider',
  NOTIFIER: 'notifier',
  ORDER_SAGA: 'orderSaga',
  CHECKOUT_SAGA: 'orderCheckoutSaga',
  PREVIEW_ORDER_HANDLER: 'previewOrderHandler',
  CHECKOUT_ORDER_HANDLER: 'checkoutOrderHandler',
  PLACE_ORDER_HANDLER: 'placePosOrderHandler',
  TRANSITION_ORDER_HANDLER: 'transitionOrderStatusHandler',
  SETTLE_ORDER_HANDLER: 'settlePosOrderHandler',
  SYNC_POS_ORDERS_HANDLER: 'syncPosOrdersHandler',
  GET_ORDERS_HANDLER: 'getRestaurantOrdersHandler',
  LIST_CUSTOMER_ORDERS_HANDLER: 'listCustomerOrdersHandler',
  GET_ORDER_BY_ID_HANDLER: 'getOrderByIdHandler',
  GET_ORDER_EVENTS_SINCE_HANDLER: 'getOrderEventsSinceHandler',
  CONTROLLER: 'orderController',
} as const;

export type OrdersProvides = {
  orderRepo: WithRequirements<Spec<OrderRepository, 'scoped'>, 'request'>;
  cartService: Spec<RedisCartService, 'singleton'>;
  orderGateway: Spec<DeterministicOrderGatewayAdapter, 'singleton'>;
  deliveryProvider: Spec<SimulatedUkCourierAdapter, 'singleton'>;
  notifier: Spec<ConsoleCaptureNotifier, 'singleton'>;
  orderSaga: Spec<OrderSettlementSaga, 'singleton'>;
  orderCheckoutSaga: WithRequirements<Spec<OrderCheckoutSaga, 'scoped'>, 'request'>;
  previewOrderHandler: Spec<PreviewOrderHandler, 'singleton'>;
  checkoutOrderHandler: WithRequirements<Spec<CheckoutOrderHandler, 'scoped'>, 'request'>;
  placePosOrderHandler: WithRequirements<Spec<PlacePosOrderHandler, 'scoped'>, 'request'>;
  transitionOrderStatusHandler: WithRequirements<
    Spec<TransitionOrderStatusHandler, 'scoped'>,
    'request'
  >;
  settlePosOrderHandler: WithRequirements<Spec<SettlePosOrderHandler, 'scoped'>, 'request'>;
  syncPosOrdersHandler: WithRequirements<Spec<SyncPosOrdersHandler, 'scoped'>, 'request'>;
  getRestaurantOrdersHandler: WithRequirements<
    Spec<GetRestaurantOrdersHandler, 'scoped'>,
    'request'
  >;
  listCustomerOrdersHandler: Spec<ListCustomerOrdersHandler, 'singleton'>;
  getOrderByIdHandler: WithRequirements<Spec<GetOrderByIdHandler, 'scoped'>, 'request'>;
  getOrderEventsSinceHandler: Spec<GetOrderEventsSinceHandler, 'singleton'>;
  orderController: WithRequirements<Spec<OrderController, 'scoped'>, 'log' | 'request'>;
};

export type OrdersResolved = {
  previewOrderHandler: PreviewOrderHandler;
  checkoutOrderHandler: CheckoutOrderHandler;
  placePosOrderHandler: PlacePosOrderHandler;
  transitionOrderStatusHandler: TransitionOrderStatusHandler;
  settlePosOrderHandler: SettlePosOrderHandler;
  syncPosOrdersHandler: SyncPosOrdersHandler;
  getRestaurantOrdersHandler: GetRestaurantOrdersHandler;
  listCustomerOrdersHandler: ListCustomerOrdersHandler;
  getOrderByIdHandler: GetOrderByIdHandler;
  getOrderEventsSinceHandler: GetOrderEventsSinceHandler;
};

export const ordersModule = defineBoundedContext<OrdersProvides, OrdersResolved>({
  name: 'Orders',
  commandDeps: [
    ORDERS_TOKENS.PREVIEW_ORDER_HANDLER,
    ORDERS_TOKENS.CHECKOUT_ORDER_HANDLER,
    ORDERS_TOKENS.PLACE_ORDER_HANDLER,
    ORDERS_TOKENS.TRANSITION_ORDER_HANDLER,
    ORDERS_TOKENS.SETTLE_ORDER_HANDLER,
    ORDERS_TOKENS.SYNC_POS_ORDERS_HANDLER,
  ],
  queryDeps: [
    ORDERS_TOKENS.GET_ORDERS_HANDLER,
    ORDERS_TOKENS.LIST_CUSTOMER_ORDERS_HANDLER,
    ORDERS_TOKENS.GET_ORDER_BY_ID_HANDLER,
    ORDERS_TOKENS.GET_ORDER_EVENTS_SINCE_HANDLER,
  ],
  module: (container) =>
    container
      .registerClass(
        ORDERS_TOKENS.REPO,
        OrderRepository,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_STORE,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.CART_SERVICE,
        RedisCartService,
        [
          CORE_TOKENS.REDIS,
        ],
        'singleton',
      )
      .registerClass(ORDERS_TOKENS.GATEWAY, DeterministicOrderGatewayAdapter, [], 'singleton')
      .registerClass(ORDERS_TOKENS.DELIVERY_PROVIDER, SimulatedUkCourierAdapter, [], 'singleton')
      .registerClass(ORDERS_TOKENS.NOTIFIER, ConsoleCaptureNotifier, [], 'singleton')
      .registerClass(
        ORDERS_TOKENS.ORDER_SAGA,
        OrderSettlementSaga,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.SAGA_REPO,
          ORDERS_TOKENS.NOTIFIER,
        ],
        'singleton',
      )
      .registerClass(
        ORDERS_TOKENS.CHECKOUT_SAGA,
        OrderCheckoutSaga,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.SAGA_REPO,
          ORDERS_TOKENS.REPO,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.PREVIEW_ORDER_HANDLER,
        PreviewOrderHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        ORDERS_TOKENS.CHECKOUT_ORDER_HANDLER,
        CheckoutOrderHandler,
        [
          CORE_TOKENS.UOW,
          ORDERS_TOKENS.REPO,
          ORDERS_TOKENS.CART_SERVICE,
          ORDERS_TOKENS.GATEWAY,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.PLACE_ORDER_HANDLER,
        PlacePosOrderHandler,
        [
          CORE_TOKENS.UOW,
          ORDERS_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.TRANSITION_ORDER_HANDLER,
        TransitionOrderStatusHandler,
        [
          CORE_TOKENS.UOW,
          ORDERS_TOKENS.REPO,
          ORDERS_TOKENS.DELIVERY_PROVIDER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.SETTLE_ORDER_HANDLER,
        SettlePosOrderHandler,
        [
          ORDERS_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.SYNC_POS_ORDERS_HANDLER,
        SyncPosOrdersHandler,
        [
          CORE_TOKENS.UOW,
          ORDERS_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.GET_ORDERS_HANDLER,
        GetRestaurantOrdersHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.LIST_CUSTOMER_ORDERS_HANDLER,
        ListCustomerOrdersHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        ORDERS_TOKENS.GET_ORDER_BY_ID_HANDLER,
        GetOrderByIdHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.GET_ORDER_EVENTS_SINCE_HANDLER,
        GetOrderEventsSinceHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        ORDERS_TOKENS.CONTROLLER,
        OrderController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          ORDERS_TOKENS.CART_SERVICE,
          ORDERS_TOKENS.REPO,
          ORDERS_TOKENS.DELIVERY_PROVIDER,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    commandBus.register('PreviewOrder', c.get(ORDERS_TOKENS.PREVIEW_ORDER_HANDLER));
    commandBus.register('CheckoutOrder', c.get(ORDERS_TOKENS.CHECKOUT_ORDER_HANDLER));
    commandBus.register('PlacePosOrder', c.get(ORDERS_TOKENS.PLACE_ORDER_HANDLER), {
      requiredPermission: 'orders:place',
    });
    commandBus.register('TransitionOrderStatus', c.get(ORDERS_TOKENS.TRANSITION_ORDER_HANDLER));
    commandBus.register('SettlePosOrder', c.get(ORDERS_TOKENS.SETTLE_ORDER_HANDLER), {
      requiredPermission: 'orders:settle',
    });
    commandBus.register('SyncPosOrders', c.get(ORDERS_TOKENS.SYNC_POS_ORDERS_HANDLER), {
      requiredPermission: 'orders:place',
    });
  },
  queries: (c, queryBus) => {
    queryBus.register('GetRestaurantOrders', c.get(ORDERS_TOKENS.GET_ORDERS_HANDLER), {
      requiredPermission: 'orders:read',
    });
    queryBus.register('ListCustomerOrders', c.get(ORDERS_TOKENS.LIST_CUSTOMER_ORDERS_HANDLER));
    queryBus.register('GetOrderById', c.get(ORDERS_TOKENS.GET_ORDER_BY_ID_HANDLER));
    queryBus.register('GetOrderEventsSince', c.get(ORDERS_TOKENS.GET_ORDER_EVENTS_SINCE_HANDLER));
  },
  subscribers: (scope, bus) => {
    scope.get<OrderSettlementSaga>(ORDERS_TOKENS.ORDER_SAGA).register(bus);
    scope.get<OrderCheckoutSaga>(ORDERS_TOKENS.CHECKOUT_SAGA).register(bus);
  },
  routes: ({ idempotencyStore }) => [
    {
      basePath: '/api/orders',
      router: createStorefrontOrderRoutes(idempotencyStore),
    },
    {
      basePath: '/api/pos/orders',
      router: createPosOrderRoutes(idempotencyStore),
    },
    {
      basePath: '/api/webhooks/delivery',
      router: deliveryWebhookRoutes,
    },
  ],
});
