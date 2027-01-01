import { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import {
  type IdempotencyStorePort,
  idempotencyMiddleware,
} from '@/core/services/idempotency-middleware';
import { openApiValidationHook } from '@/core/services/openapi-shared';
import { ORDERS_POS_TOKENS } from '@/orders/di/slices/orders-pos-slice';
import { ORDERS_STOREFRONT_TOKENS } from '@/orders/di/slices/orders-storefront-slice';
import {
  listPosOrdersRoute,
  placePosOrderRoute,
  settlePosOrderRoute,
  syncPosOrdersRoute,
} from '@/orders/services/order-pos-schemas';
import {
  checkoutOrderRoute,
  getCartRoute,
  getOrderDetailRoute,
  listMyOrdersRoute,
  previewOrderRoute,
  transitionOrderStatusRoute,
  upsertCartRoute,
} from '@/orders/services/order-storefront-schemas';
import { deliveryWebhookRoute } from '@/orders/services/order-webhook-schemas';

// Storefront cart, preview, idempotent checkout, order detail, and SSE stream routes
export function createStorefrontOrderRoutes(idempotencyStore: IdempotencyStorePort) {
  const routes = new OpenAPIHono<AppEnv>({
    defaultHook: openApiValidationHook,
  });

  routes.use('/cart/*', guard(AuthPolicy.permission('storefront:orders:place')));
  routes.use('/checkout', guard(AuthPolicy.permission('storefront:orders:place')));
  routes.get('/me', guard(AuthPolicy.permission('storefront:orders:read')));
  routes.use(
    '/checkout',
    idempotencyMiddleware({
      store: idempotencyStore,
      required: false,
    }),
  );

  routes.get(
    '/:id',
    guard(AuthPolicy.anyPermission('storefront:orders:read', 'orders:order:read')),
  );
  routes.use(
    '/:id/stream',
    guard(AuthPolicy.anyPermission('storefront:orders:read', 'orders:order:read')),
  );
  routes.patch(
    '/:id/status',
    guard(AuthPolicy.anyPermission('storefront:orders:place', 'orders:order:place')),
  );

  routes.openapi(getCartRoute, (c) =>
    c.var.di.get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER).getCart(c, c.req.valid('param')),
  );
  routes.openapi(upsertCartRoute, (c) =>
    c.var.di
      .get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER)
      .upsertCart(c, c.req.valid('param'), c.req.valid('json')),
  );
  routes.openapi(previewOrderRoute, (c) =>
    c.var.di
      .get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER)
      .previewOrder(c, c.req.valid('json')),
  );
  routes.openapi(checkoutOrderRoute, (c) =>
    c.var.di
      .get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER)
      .checkoutOrder(c, c.req.valid('json')),
  );
  routes.openapi(listMyOrdersRoute, (c) =>
    c.var.di.get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER).listMyOrders(c),
  );
  routes.get('/:id/stream', (c) =>
    c.var.di
      .get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER)
      .streamOrderEvents(c, c.req.param('id')),
  );
  routes.openapi(getOrderDetailRoute, (c) =>
    c.var.di
      .get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER)
      .getOrderDetail(c, c.req.valid('param')),
  );
  routes.openapi(transitionOrderStatusRoute, (c) =>
    c.var.di
      .get(ORDERS_STOREFRONT_TOKENS.STOREFRONT_CONTROLLER)
      .transitionOrderStatus(c, c.req.valid('param'), c.req.valid('json')),
  );

  return routes;
}

// Tenant-scoped POS order placement, bill settlement, and offline batch sync routes
export function createPosOrderRoutes(idempotencyStore: IdempotencyStorePort) {
  const routes = new OpenAPIHono<AppEnv>({
    defaultHook: openApiValidationHook,
  });

  routes.on('GET', '/', guard(AuthPolicy.permission('orders:order:read')));
  routes.on('POST', '/', guard(AuthPolicy.permission('orders:order:place')));
  routes.post('/:id/settle', guard(AuthPolicy.permission('orders:order:settle')));
  routes.post('/sync', guard(AuthPolicy.permission('orders:order:place')));

  routes.use(
    '/sync',
    idempotencyMiddleware({
      store: idempotencyStore,
      required: false,
    }),
  );

  routes.openapi(listPosOrdersRoute, (c) =>
    c.var.di.get(ORDERS_POS_TOKENS.POS_CONTROLLER).listOrders(c, c.req.valid('query')),
  );
  routes.openapi(placePosOrderRoute, (c) =>
    c.var.di.get(ORDERS_POS_TOKENS.POS_CONTROLLER).placeOrder(c, c.req.valid('json')),
  );
  routes.openapi(settlePosOrderRoute, (c) =>
    c.var.di
      .get(ORDERS_POS_TOKENS.POS_CONTROLLER)
      .settleOrder(c, c.req.valid('param'), c.req.valid('json')),
  );
  routes.openapi(syncPosOrdersRoute, (c) =>
    c.var.di.get(ORDERS_POS_TOKENS.POS_CONTROLLER).syncPosOrders(c, c.req.valid('json')),
  );

  return routes;
}

// HMAC-verified inbound 3PL courier status webhook routes
export const deliveryWebhookRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

deliveryWebhookRoutes.openapi(deliveryWebhookRoute, (c) =>
  c.var.di.get(ORDERS_POS_TOKENS.POS_CONTROLLER).handleDeliveryWebhook(c, c.req.valid('param')),
);
