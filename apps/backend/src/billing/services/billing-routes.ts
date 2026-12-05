import { OpenAPIHono } from '@hono/zod-openapi';
import {
  getRestaurantBillingRoute,
  refundOrderRoute,
  settleMerchantRoute,
} from '@/billing/services/billing-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';

export const billingRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

billingRoutes.use('/restaurant', guard(AuthPolicy.permission('ledger:read')));
billingRoutes.openapi(getRestaurantBillingRoute, (c) =>
  c.var.di.get('billingController').getRestaurantBilling(c, c.req.valid('query')),
);

billingRoutes.use('/refunds', guard(AuthPolicy.permission('orders:settle')));
billingRoutes.openapi(refundOrderRoute, (c) =>
  c.var.di.get('billingController').refundOrder(c, c.req.valid('json')),
);

billingRoutes.post(
  '/merchants/:restaurantId/settle',
  guard(AuthPolicy.tenantOrElevatedPermission('platform:support:billing-settle', 'ledger:read')),
);

billingRoutes.openapi(settleMerchantRoute, (c) =>
  c.var.di.get('billingController').settleMerchant(c, c.req.valid('param'), c.req.valid('json')),
);
