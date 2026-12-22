import type { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { auth } from '@/iam/infrastructure/better-auth';
import {
  getCurrentActorRoute,
  loginCustomerPhoneRoute,
  loginPlatformAdminRoute,
  loginPosStaffRoute,
  logoutPosStaffRoute,
  switchPosBranchRoute,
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
  router.openapi(getCurrentActorRoute, (c) => c.var.di.get('iamAuthController').getCurrentActor(c));
}
