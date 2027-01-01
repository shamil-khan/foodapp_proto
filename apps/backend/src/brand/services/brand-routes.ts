import { OpenAPIHono } from '@hono/zod-openapi';
import {
  createBrandByAdminRoute,
  listAdminBrandsRoute,
  updateBrandStatusByAdminRoute,
} from '@/brand/services/brand-admin-schemas';
import {
  createBrandBranchRoute,
  deactivateBranchRoute,
  getBrandRecoveryKeyRoute,
  listBrandBranchesRoute,
  relocateBranchRoute,
  reviewWhitelistRoute,
  rotateBrandRecoveryKeyRoute,
  updateBranchSettingsRoute,
  updateBranchStatusRoute,
  updateBrandSettingsRoute,
} from '@/brand/services/brand-pos-schemas';
import {
  listBrandsRoute,
  registerBrandRoute,
  requestBrandOnboardingOtpRoute,
  resolveBranchBySlugRoute,
  resolveBrandByHandleRoute,
} from '@/brand/services/brand-storefront-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';

// Public storefront discovery and self-service seller registration routes
export const brandRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

brandRoutes.openapi(listBrandsRoute, (c) =>
  c.var.di.get('brandController').listBrands(c, c.req.valid('query')),
);
brandRoutes.openapi(requestBrandOnboardingOtpRoute, (c) =>
  c.var.di.get('brandController').requestBrandOnboardingOtp(c, c.req.valid('json')),
);
brandRoutes.openapi(registerBrandRoute, (c) =>
  c.var.di.get('brandController').registerBrand(c, c.req.valid('json')),
);
brandRoutes.openapi(resolveBrandByHandleRoute, (c) =>
  c.var.di.get('brandController').resolveBrandByHandle(c, c.req.valid('param')),
);
brandRoutes.openapi(resolveBranchBySlugRoute, (c) =>
  c.var.di.get('brandController').resolveBranchBySlug(c, c.req.valid('param')),
);

// Tenant-scoped POS branch management routes
export const posBrandRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

posBrandRoutes.patch('/settings', guard(AuthPolicy.permission('catalog:policy:update')));
posBrandRoutes.get('/recovery-key', guard(AuthPolicy.posStaff()));
posBrandRoutes.post(
  '/recovery-key/rotate',
  guard(AuthPolicy.permission('pos:recovery:rotate-key')),
);
posBrandRoutes.get('/branches', guard(AuthPolicy.permission('brand:branch:read')));
posBrandRoutes.post(
  '/branches',
  guard(AuthPolicy.moduleEnabled('MULTI_BRANCH')),
  guard(AuthPolicy.permission('brand:branch:create')),
);
posBrandRoutes.patch(
  '/branches/:branchId/status',
  guard(
    AuthPolicy.brandOrElevatedPermission('platform:support:branch-override', 'brand:branch:update'),
  ),
);
posBrandRoutes.patch(
  '/branches/:branchId/settings',
  guard(AuthPolicy.permission('brand:branch:update')),
);
posBrandRoutes.patch(
  '/branches/:branchId/relocate',
  guard(AuthPolicy.permission('brand:branch:relocate')),
);
posBrandRoutes.post(
  '/branches/:branchId/deactivate',
  guard(AuthPolicy.permission('brand:branch:deactivate')),
);
posBrandRoutes.post(
  '/branches/:branchId/whitelist',
  guard(AuthPolicy.moduleEnabled('HOME_PICKUP')),
  guard(AuthPolicy.permission('brand:pickup-whitelist:review')),
);

posBrandRoutes.openapi(updateBrandSettingsRoute, (c) =>
  c.var.di.get('brandController').updateBrandSettings(c, c.req.valid('json')),
);
posBrandRoutes.openapi(getBrandRecoveryKeyRoute, (c) =>
  c.var.di.get('brandController').getBrandRecoveryKey(c),
);
posBrandRoutes.openapi(rotateBrandRecoveryKeyRoute, (c) =>
  c.var.di.get('brandController').rotateBrandRecoveryKey(c, c.req.valid('json')),
);
posBrandRoutes.openapi(listBrandBranchesRoute, (c) =>
  c.var.di.get('brandController').listBrandBranches(c, c.req.valid('query')),
);
posBrandRoutes.openapi(createBrandBranchRoute, (c) =>
  c.var.di.get('brandController').createBrandBranch(c, c.req.valid('json')),
);
posBrandRoutes.openapi(updateBranchStatusRoute, (c) =>
  c.var.di.get('brandController').updateBranchStatus(c, c.req.valid('param'), c.req.valid('json')),
);
posBrandRoutes.openapi(updateBranchSettingsRoute, (c) =>
  c.var.di
    .get('brandController')
    .updateBranchSettings(c, c.req.valid('param'), c.req.valid('json')),
);
posBrandRoutes.openapi(relocateBranchRoute, (c) =>
  c.var.di.get('brandController').relocateBranch(c, c.req.valid('param'), c.req.valid('json')),
);
posBrandRoutes.openapi(deactivateBranchRoute, (c) =>
  c.var.di.get('brandController').deactivateBranch(c, c.req.valid('param'), c.req.valid('json')),
);
posBrandRoutes.openapi(reviewWhitelistRoute, (c) =>
  c.var.di.get('brandController').reviewWhitelist(c, c.req.valid('param'), c.req.valid('json')),
);

// Platform admin brand provisioning and suspension oversight routes
export const adminBrandRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

adminBrandRoutes.get('/brands', guard(AuthPolicy.permission('platform:brand:read')));
adminBrandRoutes.post('/brands', guard(AuthPolicy.permission('platform:brand:create')));
adminBrandRoutes.patch(
  '/brands/:brandId/status',
  guard(AuthPolicy.permission('platform:brand:status-update')),
);

adminBrandRoutes.openapi(listAdminBrandsRoute, (c) =>
  c.var.di.get('brandController').listBrandsByAdmin(c, c.req.valid('query')),
);
adminBrandRoutes.openapi(createBrandByAdminRoute, (c) =>
  c.var.di.get('brandController').createBrandByAdmin(c, c.req.valid('json')),
);
adminBrandRoutes.openapi(updateBrandStatusByAdminRoute, (c) =>
  c.var.di
    .get('brandController')
    .updateBrandStatusByAdmin(c, c.req.valid('param'), c.req.valid('json')),
);
