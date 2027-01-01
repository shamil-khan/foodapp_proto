import { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { openApiValidationHook } from '@/core/services/openapi-shared';
import { mountIamAuthRoutes } from '@/iam/services/auth/iam-auth-routes';
import { mountCustomerIamRoutes } from '@/iam/services/customer/customer-iam-routes';
import { mountIamStaffRoleRoutes } from '@/iam/services/staff-roles/iam-staff-role-routes';
import { mountPosTerminalRoutes } from '@/iam/services/terminals/pos-terminal-routes';

export const iamRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

// Mount all four IAM capability sub-routers onto the shared /api OpenAPI router
mountPosTerminalRoutes(iamRoutes);
mountCustomerIamRoutes(iamRoutes);
mountIamStaffRoleRoutes(iamRoutes);
mountIamAuthRoutes(iamRoutes);
