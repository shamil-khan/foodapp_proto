import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import {
  createCustomerAddressRoute,
  deleteCustomerAddressRoute,
  getCustomerPreferencesRoute,
  resolveIpGeoRoute,
  saveCustomerSearchRoute,
  syncGuestCustomerDataRoute,
  toggleCustomerFavoriteRoute,
} from '@/iam/services/customer-iam-schemas';
import { loginCustomerPhoneRoute } from '@/iam/services/iam-auth-schemas';

export function mountCustomerIamRoutes(router: OpenAPIHono<AppEnv>): void {
  router.openapi(loginCustomerPhoneRoute, (c) =>
    c.var.di.get('iamAuthController').loginCustomerPhone(c, c.req.valid('json')),
  );
  router.openapi(resolveIpGeoRoute, (c) => c.var.di.get('customerIamController').resolveIpGeo(c));

  router.use('/customer/*', guard(AuthPolicy.customer()));
  router.openapi(getCustomerPreferencesRoute, (c) =>
    c.var.di.get('customerIamController').getCustomerPreferences(c),
  );
  router.openapi(createCustomerAddressRoute, (c) =>
    c.var.di.get('customerIamController').createCustomerAddress(c, c.req.valid('json')),
  );
  router.openapi(deleteCustomerAddressRoute, (c) =>
    c.var.di.get('customerIamController').deleteCustomerAddress(c, c.req.valid('param')),
  );
  router.openapi(saveCustomerSearchRoute, (c) =>
    c.var.di.get('customerIamController').saveCustomerSearch(c, c.req.valid('json')),
  );
  router.openapi(toggleCustomerFavoriteRoute, (c) =>
    c.var.di.get('customerIamController').toggleCustomerFavorite(c, c.req.valid('json')),
  );
  router.openapi(syncGuestCustomerDataRoute, (c) =>
    c.var.di.get('customerIamController').syncGuestCustomerData(c, c.req.valid('json')),
  );
}
