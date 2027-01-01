import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { auth } from '@/iam/infrastructure/better-auth';
import {
  assignPlatformStaffRoleRoute,
  createPlatformRoleRoute,
  deletePlatformRoleRoute,
  getCurrentActorRoute,
  listPlatformRolesRoute,
  listPlatformStaffRoute,
  loginCustomerPhoneRoute,
  loginPlatformAdminRoute,
  loginPosStaffRoute,
  logoutPosStaffRoute,
  switchPosBranchRoute,
  updatePlatformRoleRoute,
} from '@/iam/services/auth/iam-auth-schemas';

// Mounts customer, platform admin, Better Auth, and POS shift authentication endpoints
export function mountIamAuthRoutes(router: OpenAPIHono<AppEnv>): void {
  router.openapi(loginCustomerPhoneRoute, (c) =>
    c.var.di.get('iamAuthController').loginCustomerPhone(c, c.req.valid('json')),
  );

  router.openapi(loginPlatformAdminRoute, (c) =>
    c.var.di.get('iamAuthController').loginPlatformAdmin(c, c.req.valid('json')),
  );

  router.on(
    [
      'POST',
      'GET',
    ],
    '/auth/**',
    (c) => auth.handler(c.req.raw),
  );

  router.openapi(loginPosStaffRoute, (c) =>
    c.var.di.get('iamAuthController').loginPosStaff(c, c.req.valid('json')),
  );

  router.post('/pos/auth/switch-branch', guard(AuthPolicy.posStaff()));
  router.openapi(switchPosBranchRoute, (c) =>
    c.var.di.get('iamAuthController').switchPosBranch(c, c.req.valid('json')),
  );

  router.openapi(logoutPosStaffRoute, (c) => c.var.di.get('iamAuthController').logoutPosStaff(c));
  router.get('/admin/roles', guard(AuthPolicy.permission('platform:role:read')));
  router.get('/admin/staff', guard(AuthPolicy.permission('platform:role:read')));
  router.post('/admin/roles', guard(AuthPolicy.permission('platform:role:create')));
  router.patch('/admin/roles/:roleId', guard(AuthPolicy.permission('platform:role:update')));
  router.delete('/admin/roles/:roleId', guard(AuthPolicy.permission('platform:role:delete')));
  router.post(
    '/admin/staff/:userId/role',
    guard(AuthPolicy.permission('platform:staff:assign-role')),
  );

  router.openapi(listPlatformStaffRoute, (c) =>
    c.var.di.get('iamAuthController').listPlatformStaff(c),
  );
  router.openapi(listPlatformRolesRoute, (c) =>
    c.var.di.get('iamAuthController').listPlatformRoles(c),
  );
  router.openapi(createPlatformRoleRoute, (c) =>
    c.var.di.get('iamAuthController').createPlatformRole(c, c.req.valid('json')),
  );
  router.openapi(updatePlatformRoleRoute, (c) =>
    c.var.di
      .get('iamAuthController')
      .updatePlatformRole(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deletePlatformRoleRoute, (c) =>
    c.var.di.get('iamAuthController').deletePlatformRole(c, c.req.valid('param')),
  );
  router.openapi(assignPlatformStaffRoleRoute, (c) =>
    c.var.di
      .get('iamAuthController')
      .assignPlatformStaffRole(c, c.req.valid('param'), c.req.valid('json')),
  );

  router.openapi(getCurrentActorRoute, (c) => c.var.di.get('iamAuthController').getCurrentActor(c));
}
