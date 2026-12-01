import { OpenAPIHono } from '@hono/zod-openapi';
import {
  createMenuItemRoute,
  discoverUkDishesRoute,
  getBranchMenuSnapshotRoute,
  listBrandCategoriesRoute,
  reviewPriceOverrideRoute,
  upsertBranchMenuOverrideRoute,
  upsertPricingPolicyRoute,
} from '@/catalog/services/catalog-schemas';
import type { AppEnv } from '@/container';
import { openApiValidationHook } from '@/core/services/openapi-shared';
import { requirePermission, requireTenantOrSupportTicket } from '@/iam/services/auth-middleware';

export const catalogRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

catalogRoutes.openapi(discoverUkDishesRoute, (c) =>
  c.var.di.get('catalogController').discoverUkDishes(c, c.req.valid('query')),
);

catalogRoutes.openapi(getBranchMenuSnapshotRoute, (c) =>
  c.var.di
    .get('catalogController')
    .getBranchMenuSnapshot(c, c.req.valid('param'), c.req.valid('query')),
);

export const posCatalogRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

posCatalogRoutes.get(
  '/categories',
  requireTenantOrSupportTicket({
    tenantPermissions: [
      'orders:read',
      'catalog:items:manage',
    ],
    supportScope: 'platform:support:catalog-override',
  }),
);
posCatalogRoutes.put('/pricing-policy', requirePermission('pricing:policy:manage'));
posCatalogRoutes.put(
  '/branches/:branchId/menu/:itemId',
  requireTenantOrSupportTicket({
    tenantPermissions: [
      'catalog:items:manage',
      'catalog:price:update',
    ],
    supportScope: 'platform:support:catalog-override',
    resolveTargetIds: (c) => ({
      branchId: c.req.param('branchId'),
      targetResourceId: c.req.param('itemId'),
    }),
  }),
);
posCatalogRoutes.post(
  '/branches/:branchId/menu/:itemId/review',
  requirePermission('catalog:price:approve'),
);
posCatalogRoutes.post(
  '/items',
  requireTenantOrSupportTicket({
    tenantPermissions: [
      'catalog:items:manage',
    ],
    supportScope: 'platform:support:catalog-override',
  }),
);

posCatalogRoutes.openapi(listBrandCategoriesRoute, (c) =>
  c.var.di.get('catalogController').listBrandCategories(c, c.req.valid('query')),
);
posCatalogRoutes.openapi(upsertPricingPolicyRoute, (c) =>
  c.var.di.get('catalogController').upsertPricingPolicy(c, c.req.valid('json')),
);
posCatalogRoutes.openapi(upsertBranchMenuOverrideRoute, (c) =>
  c.var.di
    .get('catalogController')
    .upsertBranchMenuOverride(c, c.req.valid('param'), c.req.valid('json')),
);
posCatalogRoutes.openapi(reviewPriceOverrideRoute, (c) =>
  c.var.di
    .get('catalogController')
    .reviewPriceOverride(c, c.req.valid('param'), c.req.valid('json')),
);
posCatalogRoutes.openapi(createMenuItemRoute, (c) =>
  c.var.di.get('catalogController').createMenuItem(c, c.req.valid('json')),
);
