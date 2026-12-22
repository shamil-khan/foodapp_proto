import { OpenAPIHono } from '@hono/zod-openapi';
import {
  createBrandByAdminRoute,
  listAdminBrandsRoute,
  updateBrandStatusByAdminRoute,
} from '@/brand/services/brand-admin-schemas';
import {
  createBrandBranchRoute,
  listBrandBranchesRoute,
  reviewWhitelistRoute,
  updateBranchSettingsRoute,
  updateBranchStatusRoute,
} from '@/brand/services/brand-pos-schemas';
import {
  listBrandsRoute,
  registerBrandRoute,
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

posBrandRoutes.get('/branches', guard(AuthPolicy.permission('orders:read')));
posBrandRoutes.post('/branches', guard(AuthPolicy.permission('brand:branches:create')));
posBrandRoutes.patch(
  '/branches/:branchId/status',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:branch-override',
      'branch:status:manage',
    ),
  ),
);
posBrandRoutes.patch(
  '/branches/:branchId/settings',
  guard(AuthPolicy.permission('branch:settings:manage')),
);
posBrandRoutes.post(
  '/branches/:branchId/whitelist',
  guard(AuthPolicy.permission('branch:whitelist:manage')),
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
posBrandRoutes.openapi(reviewWhitelistRoute, (c) =>
  c.var.di.get('brandController').reviewWhitelist(c, c.req.valid('param'), c.req.valid('json')),
);

// Platform admin brand provisioning and suspension oversight routes
export const adminBrandRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

adminBrandRoutes.use('/brands', guard(AuthPolicy.permission('platform:brands:manage')));
adminBrandRoutes.use('/brands/*', guard(AuthPolicy.permission('platform:brands:manage')));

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
