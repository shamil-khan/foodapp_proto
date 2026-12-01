import { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { openApiValidationHook } from '@/core/services/openapi-shared';
import { auth } from '@/iam/infrastructure/better-auth';
import {
  requireCustomer,
  requirePermission,
  requirePosStaff,
} from '@/iam/services/auth-middleware';
import {
  assignStaffBranchAccessRoute,
  createCustomerAddressRoute,
  createPosStaffRoute,
  createStaffRoleRoute,
  deleteCustomerAddressRoute,
  deleteStaffRoleRoute,
  getCurrentActorRoute,
  getCustomerPreferencesRoute,
  listAssignablePermissionsRoute,
  listPosStaffRoute,
  listStaffRolesRoute,
  loginCustomerPhoneRoute,
  loginPlatformAdminRoute,
  loginPosStaffRoute,
  logoutPosStaffRoute,
  resolveIpGeoRoute,
  saveCustomerSearchRoute,
  switchPosBranchRoute,
  syncGuestCustomerDataRoute,
  toggleCustomerFavoriteRoute,
  updateStaffRoleRoute,
} from '@/iam/services/iam-schemas';

export const iamRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

iamRoutes.openapi(loginCustomerPhoneRoute, (c) =>
  c.var.di.get('iamController').loginCustomerPhone(c, c.req.valid('json')),
);

iamRoutes.openapi(loginPlatformAdminRoute, (c) =>
  c.var.di.get('iamController').loginPlatformAdmin(c, c.req.valid('json')),
);

iamRoutes.openapi(resolveIpGeoRoute, (c) => c.var.di.get('iamController').resolveIpGeo(c));

iamRoutes.use('/customer/*', requireCustomer());
iamRoutes.openapi(getCustomerPreferencesRoute, (c) =>
  c.var.di.get('iamController').getCustomerPreferences(c),
);
iamRoutes.openapi(createCustomerAddressRoute, (c) =>
  c.var.di.get('iamController').createCustomerAddress(c, c.req.valid('json')),
);
iamRoutes.openapi(deleteCustomerAddressRoute, (c) =>
  c.var.di.get('iamController').deleteCustomerAddress(c, c.req.valid('param')),
);
iamRoutes.openapi(saveCustomerSearchRoute, (c) =>
  c.var.di.get('iamController').saveCustomerSearch(c, c.req.valid('json')),
);
iamRoutes.openapi(toggleCustomerFavoriteRoute, (c) =>
  c.var.di.get('iamController').toggleCustomerFavorite(c, c.req.valid('json')),
);
iamRoutes.openapi(syncGuestCustomerDataRoute, (c) =>
  c.var.di.get('iamController').syncGuestCustomerData(c, c.req.valid('json')),
);

iamRoutes.on(
  [
    'POST',
    'GET',
  ],
  '/auth/**',
  (c) => auth.handler(c.req.raw),
);

iamRoutes.openapi(loginPosStaffRoute, (c) =>
  c.var.di.get('iamController').loginPosStaff(c, c.req.valid('json')),
);

// Fail-fast guard: switching active branch requires an authenticated POS_STAFF shift token
iamRoutes.post('/pos/auth/switch-branch', requirePosStaff());
iamRoutes.openapi(switchPosBranchRoute, (c) =>
  c.var.di.get('iamController').switchPosBranch(c, c.req.valid('json')),
);

iamRoutes.openapi(logoutPosStaffRoute, (c) => c.var.di.get('iamController').logoutPosStaff(c));
iamRoutes.openapi(getCurrentActorRoute, (c) => c.var.di.get('iamController').getCurrentActor(c));

iamRoutes.use('/pos/roles', requirePermission('staff:roles:manage'));
iamRoutes.use('/pos/roles/*', requirePermission('staff:roles:manage'));

iamRoutes.openapi(listAssignablePermissionsRoute, (c) =>
  c.var.di.get('iamController').listAssignablePermissions(c),
);
iamRoutes.openapi(listStaffRolesRoute, (c) =>
  c.var.di.get('iamController').listStaffRoles(c, c.req.valid('query')),
);
iamRoutes.openapi(createStaffRoleRoute, (c) =>
  c.var.di.get('iamController').createStaffRole(c, c.req.valid('json')),
);
iamRoutes.openapi(updateStaffRoleRoute, (c) =>
  c.var.di.get('iamController').updateStaffRole(c, c.req.valid('param'), c.req.valid('json')),
);
iamRoutes.openapi(deleteStaffRoleRoute, (c) =>
  c.var.di.get('iamController').deleteStaffRole(c, c.req.valid('param')),
);

iamRoutes.use('/pos/staff', requirePermission('staff:manage'));
iamRoutes.use('/pos/staff/*', requirePermission('staff:manage'));

iamRoutes.openapi(listPosStaffRoute, (c) =>
  c.var.di.get('iamController').listPosStaff(c, c.req.valid('query')),
);
iamRoutes.openapi(createPosStaffRoute, (c) =>
  c.var.di.get('iamController').createPosStaff(c, c.req.valid('json')),
);
iamRoutes.openapi(assignStaffBranchAccessRoute, (c) =>
  c.var.di
    .get('iamController')
    .assignStaffBranchAccess(c, c.req.valid('param'), c.req.valid('json')),
);
