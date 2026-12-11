import { OpenAPIHono } from '@hono/zod-openapi';
import {
  createMenuItemRoute,
  discoverDishesRoute,
  getBranchMenuSnapshotRoute,
  listBrandCategoriesRoute,
  reviewPriceOverrideRoute,
  upsertBranchMenuOverrideRoute,
  upsertPricingPolicyRoute,
} from '@/catalog/services/catalog-schemas';
import { mountPosCatalogManagementRoutes } from '@/catalog/services/pos-catalog-routes';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';

export const catalogRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

catalogRoutes.openapi(discoverDishesRoute, (c) =>
  c.var.di.get('catalogController').discoverDishes(c, c.req.valid('query')),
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
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'orders:read',
      'catalog:items:manage',
    ),
  ),
);
posCatalogRoutes.put('/pricing-policy', guard(AuthPolicy.permission('pricing:policy:manage')));
posCatalogRoutes.put(
  '/branches/:branchId/menu/:itemId',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:items:manage',
      'catalog:price:update',
    ),
  ),
);
posCatalogRoutes.post(
  '/branches/:branchId/menu/:itemId/review',
  guard(AuthPolicy.permission('catalog:price:approve')),
);
posCatalogRoutes.post(
  '/items',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:items:manage',
    ),
  ),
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

mountPosCatalogManagementRoutes(posCatalogRoutes);
