import { defineBoundedContext } from '@/core/di/bounded-context';
import {
  type OrdersFulfillmentProvides,
  registerOrdersFulfillmentBindings,
  registerOrdersFulfillmentCommands,
  registerOrdersFulfillmentSubscribers,
} from '@/orders/di/slices/orders-fulfillment-slice';
import {
  type OrdersPosProvides,
  registerOrdersPosBindings,
  registerOrdersPosCommands,
  registerOrdersPosQueries,
} from '@/orders/di/slices/orders-pos-slice';
import {
  type OrdersStorefrontProvides,
  registerOrdersStorefrontBindings,
  registerOrdersStorefrontCommands,
  registerOrdersStorefrontQueries,
  registerOrdersStorefrontSubscribers,
} from '@/orders/di/slices/orders-storefront-slice';

type OrdersProvides = OrdersStorefrontProvides & OrdersPosProvides & OrdersFulfillmentProvides;

import {
  createPosOrderRoutes,
  createStorefrontOrderRoutes,
  deliveryWebhookRoutes,
} from '@/orders/services/order-routes';

// Bounded context definition composing Storefront, POS, and Fulfillment vertical slices
export const ordersModule = defineBoundedContext<OrdersProvides>({
  name: 'Orders',
  module: (container) =>
    container
      .use(registerOrdersStorefrontBindings)
      .use(registerOrdersPosBindings)
      .use(registerOrdersFulfillmentBindings),
  commands: (c, commandBus) => {
    registerOrdersStorefrontCommands(c, commandBus);
    registerOrdersPosCommands(c, commandBus);
    registerOrdersFulfillmentCommands(c, commandBus);
  },
  queries: (c, queryBus) => {
    registerOrdersStorefrontQueries(c, queryBus);
    registerOrdersPosQueries(c, queryBus);
  },
  subscribers: (scope, bus) => {
    registerOrdersStorefrontSubscribers(scope, bus);
    registerOrdersFulfillmentSubscribers(scope, bus);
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
