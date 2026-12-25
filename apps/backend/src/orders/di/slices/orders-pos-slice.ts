import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { Result } from '@/core/domain/result';
import {
  type GetBranchOrdersQuery,
  GetBranchOrdersQueryHandler,
  type PosOrderSummaryDto,
} from '@/orders/application/pos/get-branch-orders-query-handler';
import {
  type GetOrderByIdQuery,
  GetOrderByIdQueryHandler,
  type OrderDetailDto,
} from '@/orders/application/pos/get-order-by-id-query-handler';
import {
  type GetOrderEventsSinceQuery,
  GetOrderEventsSinceQueryHandler,
  type OrderStreamEventDto,
} from '@/orders/application/pos/get-order-events-since-query-handler';
import {
  type PlacePosOrderCommand,
  PlacePosOrderCommandHandler,
  type PlacePosOrderResultDto,
} from '@/orders/application/pos/place-pos-order-command-handler';
import {
  type SettlePosOrderCommand,
  SettlePosOrderCommandHandler,
} from '@/orders/application/pos/settle-pos-order-command-handler';
import {
  type SyncPosOrdersCommand,
  SyncPosOrdersCommandHandler,
  type SyncPosOrdersResultDto,
} from '@/orders/application/pos/sync-pos-orders-command-handler';
import {
  type TransitionOrderStatusCommand,
  TransitionOrderStatusCommandHandler,
  type TransitionOrderStatusResultDto,
} from '@/orders/application/pos/transition-order-status-command-handler';
import {
  ORDERS_STOREFRONT_TOKENS,
  type OrdersStorefrontProvides,
} from '@/orders/di/slices/orders-storefront-slice';
import { SimulatedCourierAdapter } from '@/orders/infrastructure/mocks/simulated-courier';
import { OrderPosController } from '@/orders/services/order-pos-controller';

// Type-safe CQRS contract declarations for POS orders, status transitions, bill settlement & offline sync
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    PlacePosOrder: CommandSpec<PlacePosOrderCommand, Result<PlacePosOrderResultDto>>;
    TransitionOrderStatus: CommandSpec<
      TransitionOrderStatusCommand,
      Result<TransitionOrderStatusResultDto>
    >;
    SettlePosOrder: CommandSpec<SettlePosOrderCommand, Result<void>>;
    SyncPosOrders: CommandSpec<SyncPosOrdersCommand, Result<SyncPosOrdersResultDto>>;
  }

  interface AppQueryMap {
    GetBranchOrders: QuerySpec<GetBranchOrdersQuery, PosOrderSummaryDto[]>;
    GetOrderById: QuerySpec<GetOrderByIdQuery, OrderDetailDto | null>;
    GetOrderEventsSince: QuerySpec<GetOrderEventsSinceQuery, OrderStreamEventDto[]>;
  }
}

export const ORDERS_POS_TOKENS = {
  DELIVERY_PROVIDER: 'deliveryProvider',
  PLACE_ORDER_HANDLER: 'placePosOrderCommandHandler',
  TRANSITION_ORDER_HANDLER: 'transitionOrderStatusCommandHandler',
  SETTLE_ORDER_HANDLER: 'settlePosOrderCommandHandler',
  SYNC_POS_ORDERS_HANDLER: 'syncPosOrdersCommandHandler',
  GET_ORDERS_HANDLER: 'getBranchOrdersQueryHandler',
  GET_ORDER_BY_ID_HANDLER: 'getOrderByIdQueryHandler',
  GET_ORDER_EVENTS_SINCE_HANDLER: 'getOrderEventsSinceQueryHandler',
  POS_CONTROLLER: 'orderPosController',
} as const;

export type OrdersPosProvides = {
  deliveryProvider: Spec<SimulatedCourierAdapter, 'singleton'>;
  placePosOrderCommandHandler: WithRequirements<
    Spec<PlacePosOrderCommandHandler, 'scoped'>,
    'request'
  >;
  transitionOrderStatusCommandHandler: WithRequirements<
    Spec<TransitionOrderStatusCommandHandler, 'scoped'>,
    'request'
  >;
  settlePosOrderCommandHandler: WithRequirements<
    Spec<SettlePosOrderCommandHandler, 'scoped'>,
    'request'
  >;
  syncPosOrdersCommandHandler: WithRequirements<
    Spec<SyncPosOrdersCommandHandler, 'scoped'>,
    'request'
  >;
  getBranchOrdersQueryHandler: WithRequirements<
    Spec<GetBranchOrdersQueryHandler, 'scoped'>,
    'request'
  >;
  getOrderByIdQueryHandler: WithRequirements<Spec<GetOrderByIdQueryHandler, 'scoped'>, 'request'>;
  getOrderEventsSinceQueryHandler: WithRequirements<
    Spec<GetOrderEventsSinceQueryHandler, 'scoped'>,
    'request'
  >;
  orderPosController: WithRequirements<Spec<OrderPosController, 'scoped'>, 'log' | 'request'>;
};

// Registers 3PL courier adapter, POS command handlers, and order read-model query handlers
export function registerOrdersPosBindings(
  container: Container<CoreWithBusDeps & OrdersStorefrontProvides>,
): Container<CoreWithBusDeps & OrdersStorefrontProvides & OrdersPosProvides> {
  return container
    .registerClass(
      ORDERS_POS_TOKENS.DELIVERY_PROVIDER,
      SimulatedCourierAdapter,
      [
        CORE_TOKENS.ENV,
      ],
      'singleton',
    )
    .registerClass(
      ORDERS_POS_TOKENS.PLACE_ORDER_HANDLER,
      PlacePosOrderCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        ORDERS_STOREFRONT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.TRANSITION_ORDER_HANDLER,
      TransitionOrderStatusCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        ORDERS_STOREFRONT_TOKENS.LOOKUP_ADAPTER,
        ORDERS_POS_TOKENS.DELIVERY_PROVIDER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.SETTLE_ORDER_HANDLER,
      SettlePosOrderCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.SYNC_POS_ORDERS_HANDLER,
      SyncPosOrdersCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        ORDERS_STOREFRONT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.GET_ORDERS_HANDLER,
      GetBranchOrdersQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.GET_ORDER_BY_ID_HANDLER,
      GetOrderByIdQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.GET_ORDER_EVENTS_SINCE_HANDLER,
      GetOrderEventsSinceQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      ORDERS_POS_TOKENS.POS_CONTROLLER,
      OrderPosController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires POS order placement, transition, settlement & offline sync commands onto CommandBus
export function registerOrdersPosCommands(
  c: ContextResolver<InferContextResolved<OrdersPosProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('PlacePosOrder', c.get(ORDERS_POS_TOKENS.PLACE_ORDER_HANDLER), {
    requiredPermission: 'orders:place',
  });
  commandBus.register('TransitionOrderStatus', c.get(ORDERS_POS_TOKENS.TRANSITION_ORDER_HANDLER));
  commandBus.register('SettlePosOrder', c.get(ORDERS_POS_TOKENS.SETTLE_ORDER_HANDLER), {
    requiredPermission: 'orders:settle',
  });
  commandBus.register('SyncPosOrders', c.get(ORDERS_POS_TOKENS.SYNC_POS_ORDERS_HANDLER), {
    requiredPermission: 'orders:place',
  });
}

// Wires branch orders, order detail & SSE stream replay queries onto QueryBus
export function registerOrdersPosQueries(
  c: ContextResolver<InferContextResolved<OrdersPosProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('GetBranchOrders', c.get(ORDERS_POS_TOKENS.GET_ORDERS_HANDLER), {
    requiredPermission: 'orders:read',
  });
  queryBus.register('GetOrderById', c.get(ORDERS_POS_TOKENS.GET_ORDER_BY_ID_HANDLER));
  queryBus.register('GetOrderEventsSince', c.get(ORDERS_POS_TOKENS.GET_ORDER_EVENTS_SINCE_HANDLER));
}
