import { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';
import { auth } from '@/iam/infrastructure/better-auth';
import { mountCustomerIamRoutes } from '@/iam/services/customer-iam-routes';
import {
  getCurrentActorRoute,
  loginPlatformAdminRoute,
  loginPosStaffRoute,
  logoutPosStaffRoute,
  switchPosBranchRoute,
} from '@/iam/services/iam-auth-schemas';
import { mountIamStaffRoleRoutes } from '@/iam/services/iam-staff-role-routes';
import { mountPosDeviceRoutes } from '@/iam/services/pos-device-routes';

export const iamRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

mountPosDeviceRoutes(iamRoutes);
mountCustomerIamRoutes(iamRoutes);
mountIamStaffRoleRoutes(iamRoutes);

iamRoutes.openapi(loginPlatformAdminRoute, (c) =>
  c.var.di.get('iamAuthController').loginPlatformAdmin(c, c.req.valid('json')),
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
  c.var.di.get('iamAuthController').loginPosStaff(c, c.req.valid('json')),
);

iamRoutes.post('/pos/auth/switch-branch', guard(AuthPolicy.posStaff()));
iamRoutes.openapi(switchPosBranchRoute, (c) =>
  c.var.di.get('iamAuthController').switchPosBranch(c, c.req.valid('json')),
);

iamRoutes.openapi(logoutPosStaffRoute, (c) => c.var.di.get('iamAuthController').logoutPosStaff(c));
iamRoutes.openapi(getCurrentActorRoute, (c) =>
  c.var.di.get('iamAuthController').getCurrentActor(c),
);
