import type { Spec, WithRequirements } from '@inferdi/inferdi';
import type { ScopedFactory } from '@/core/application/scoped-factory';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';
import { AppLogger } from '@/logger';
import { RedisCartService } from '@/orders/application/cart-service';
import {
  CheckoutOrderHandler,
  PlacePosOrderHandler,
  PreviewOrderHandler,
  SettlePosOrderHandler,
  TransitionOrderStatusHandler,
} from '@/orders/application/commands';
import { ProcessDeliveryWebhookHandler } from '@/orders/application/delivery-webhook-command';
import { OrderCheckoutSaga } from '@/orders/application/order-checkout-saga';
import { OrderSettlementSaga } from '@/orders/application/order-saga';
import { SyncPosOrdersHandler } from '@/orders/application/pos-sync-command';
import {
  GetBranchOrdersHandler,
  GetOrderByIdHandler,
  GetOrderEventsSinceHandler,
  ListCustomerOrdersHandler,
} from '@/orders/application/queries';
import { ConsoleCaptureNotifier } from '@/orders/infrastructure/mocks/console-capture-notifier';
import { DeterministicOrderGatewayAdapter } from '@/orders/infrastructure/mocks/deterministic-order-gateway';
import { SimulatedCourierAdapter } from '@/orders/infrastructure/mocks/simulated-courier';
import { OrderRepository } from '@/orders/infrastructure/order-repository';
import { OrderController } from '@/orders/services/order-controller';
import {
  createPosOrderRoutes,
  createStorefrontOrderRoutes,
  deliveryWebhookRoutes,
} from '@/orders/services/order-routes';

const ORDERS_TOKENS = {
  REPO: 'orderRepo',
  REPO_FACTORY: 'orderRepoFactory',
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
  PROCESS_DELIVERY_WEBHOOK_HANDLER: 'processDeliveryWebhookHandler',
  GET_ORDERS_HANDLER: 'getBranchOrdersHandler',
  LIST_CUSTOMER_ORDERS_HANDLER: 'listCustomerOrdersHandler',
  GET_ORDER_BY_ID_HANDLER: 'getOrderByIdHandler',
  GET_ORDER_EVENTS_SINCE_HANDLER: 'getOrderEventsSinceHandler',
  CONTROLLER: 'orderController',
} as const;

export type OrdersProvides = {
  orderRepo: WithRequirements<Spec<OrderRepository, 'scoped'>, 'request'>;
  orderRepoFactory: Spec<ScopedFactory<OrderRepository>, 'singleton'>;
  cartService: Spec<RedisCartService, 'singleton'>;
  orderGateway: Spec<DeterministicOrderGatewayAdapter, 'singleton'>;
  deliveryProvider: Spec<SimulatedCourierAdapter, 'singleton'>;
  notifier: Spec<ConsoleCaptureNotifier, 'singleton'>;
  orderSaga: Spec<OrderSettlementSaga, 'singleton'>;
  orderCheckoutSaga: Spec<OrderCheckoutSaga, 'singleton'>;
  previewOrderHandler: Spec<PreviewOrderHandler, 'singleton'>;
  checkoutOrderHandler: WithRequirements<Spec<CheckoutOrderHandler, 'scoped'>, 'request'>;
  placePosOrderHandler: WithRequirements<Spec<PlacePosOrderHandler, 'scoped'>, 'request'>;
  transitionOrderStatusHandler: WithRequirements<
    Spec<TransitionOrderStatusHandler, 'scoped'>,
    'request'
  >;
  settlePosOrderHandler: WithRequirements<Spec<SettlePosOrderHandler, 'scoped'>, 'request'>;
  syncPosOrdersHandler: WithRequirements<Spec<SyncPosOrdersHandler, 'scoped'>, 'request'>;
  processDeliveryWebhookHandler: WithRequirements<
    Spec<ProcessDeliveryWebhookHandler, 'scoped'>,
    'request'
  >;
  getBranchOrdersHandler: WithRequirements<Spec<GetBranchOrdersHandler, 'scoped'>, 'request'>;
  listCustomerOrdersHandler: WithRequirements<Spec<ListCustomerOrdersHandler, 'scoped'>, 'request'>;
  getOrderByIdHandler: WithRequirements<Spec<GetOrderByIdHandler, 'scoped'>, 'request'>;
  getOrderEventsSinceHandler: WithRequirements<
    Spec<GetOrderEventsSinceHandler, 'scoped'>,
    'request'
  >;
  orderController: WithRequirements<Spec<OrderController, 'scoped'>, 'log' | 'request'>;
};

export type OrdersResolved = {
  orderSaga: OrderSettlementSaga;
  orderCheckoutSaga: OrderCheckoutSaga;
  previewOrderHandler: PreviewOrderHandler;
  checkoutOrderHandler: CheckoutOrderHandler;
  placePosOrderHandler: PlacePosOrderHandler;
  transitionOrderStatusHandler: TransitionOrderStatusHandler;
  settlePosOrderHandler: SettlePosOrderHandler;
  syncPosOrdersHandler: SyncPosOrdersHandler;
  processDeliveryWebhookHandler: ProcessDeliveryWebhookHandler;
  getBranchOrdersHandler: GetBranchOrdersHandler;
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
    ORDERS_TOKENS.PROCESS_DELIVERY_WEBHOOK_HANDLER,
  ],
  queryDeps: [
    ORDERS_TOKENS.GET_ORDERS_HANDLER,
    ORDERS_TOKENS.LIST_CUSTOMER_ORDERS_HANDLER,
    ORDERS_TOKENS.GET_ORDER_BY_ID_HANDLER,
    ORDERS_TOKENS.GET_ORDER_EVENTS_SINCE_HANDLER,
  ],
  module: (container) =>
    container
      .registerFactory(
        ORDERS_TOKENS.REPO_FACTORY,
        (c): ScopedFactory<OrderRepository> => {
          const createScope = c.get(CORE_TOKENS.SCOPE_FACTORY);
          return (request) => {
            const scope = createScope({
              request,
              log: new AppLogger(request.requestId),
            });
            return {
              service: scope.get<OrderRepository>(ORDERS_TOKENS.REPO),
              dispose: () => scope.dispose(),
            };
          };
        },
        [
          CORE_TOKENS.SCOPE_FACTORY,
        ],
        'singleton',
      )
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
      .registerClass(ORDERS_TOKENS.DELIVERY_PROVIDER, SimulatedCourierAdapter, [], 'singleton')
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
          ORDERS_TOKENS.REPO_FACTORY,
        ],
        'singleton',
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
        ORDERS_TOKENS.PROCESS_DELIVERY_WEBHOOK_HANDLER,
        ProcessDeliveryWebhookHandler,
        [
          ORDERS_TOKENS.REPO,
          ORDERS_TOKENS.DELIVERY_PROVIDER,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.GET_ORDERS_HANDLER,
        GetBranchOrdersHandler,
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
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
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
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        ORDERS_TOKENS.CONTROLLER,
        OrderController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          ORDERS_TOKENS.CART_SERVICE,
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
    commandBus.register(
      'ProcessDeliveryWebhook',
      c.get(ORDERS_TOKENS.PROCESS_DELIVERY_WEBHOOK_HANDLER),
    );
  },
  queries: (c, queryBus) => {
    queryBus.register('GetBranchOrders', c.get(ORDERS_TOKENS.GET_ORDERS_HANDLER), {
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
