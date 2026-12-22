import { OpenAPIHono } from '@hono/zod-openapi';
import { CATALOG_DISCOVERY_TOKENS } from '@/catalog/di/slices/catalog-discovery-slice';
import { CATALOG_MANAGEMENT_TOKENS } from '@/catalog/di/slices/catalog-management-slice';
import {
  discoverDishesRoute,
  getBranchMenuSnapshotRoute,
} from '@/catalog/services/catalog-discovery-schemas';
import {
  reviewPriceOverrideRoute,
  upsertBranchMenuOverrideRoute,
  upsertPricingPolicyRoute,
} from '@/catalog/services/catalog-pricing-schemas';
import { mountPosCatalogManagementRoutes } from '@/catalog/services/pos-catalog-routes';
import { listBrandCategoriesRoute } from '@/catalog/services/pos-category-schemas';
import { createMenuItemRoute } from '@/catalog/services/pos-item-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';

// Public storefront discovery and compiled branch menu snapshot routes
export const catalogRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

catalogRoutes.openapi(discoverDishesRoute, (c) =>
  c.var.di.get(CATALOG_DISCOVERY_TOKENS.CONTROLLER).discoverDishes(c, c.req.valid('query')),
);
catalogRoutes.openapi(getBranchMenuSnapshotRoute, (c) =>
  c.var.di
    .get(CATALOG_DISCOVERY_TOKENS.CONTROLLER)
    .getBranchMenuSnapshot(c, c.req.valid('param'), c.req.valid('query')),
);

// Tenant-scoped POS & backoffice catalog, category CRUD, item CRUD & pricing governance routes
export const posCatalogRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

posCatalogRoutes.use(
  '/pricing-policy',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'pricing:policy:manage',
    ),
  ),
);
posCatalogRoutes.use(
  '/branches/:branchId/menu/:itemId',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:menu:manage',
    ),
  ),
);
posCatalogRoutes.use(
  '/branches/:branchId/menu/:itemId/review',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:price:approve',
    ),
  ),
);
posCatalogRoutes.get(
  '/categories',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:menu:manage',
      'catalog:price:update',
      'catalog:price:approve',
      'pricing:policy:manage',
    ),
  ),
);
posCatalogRoutes.post(
  '/items',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:menu:manage',
    ),
  ),
);

posCatalogRoutes.openapi(upsertPricingPolicyRoute, (c) =>
  c.var.di
    .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
    .upsertPricingPolicy(c, c.req.valid('json')),
);
posCatalogRoutes.openapi(upsertBranchMenuOverrideRoute, (c) =>
  c.var.di
    .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
    .upsertBranchMenuOverride(c, c.req.valid('param'), c.req.valid('json')),
);
posCatalogRoutes.openapi(reviewPriceOverrideRoute, (c) =>
  c.var.di
    .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
    .reviewPriceOverride(c, c.req.valid('param'), c.req.valid('json')),
);
posCatalogRoutes.openapi(listBrandCategoriesRoute, (c) =>
  c.var.di
    .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
    .listBrandCategories(c, c.req.valid('query')),
);
posCatalogRoutes.openapi(createMenuItemRoute, (c) =>
  c.var.di.get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER).createMenuItem(c, c.req.valid('json')),
);

mountPosCatalogManagementRoutes(posCatalogRoutes);
