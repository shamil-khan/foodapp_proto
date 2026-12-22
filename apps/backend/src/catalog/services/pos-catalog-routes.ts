import type { OpenAPIHono } from '@hono/zod-openapi';
import { CATALOG_MANAGEMENT_TOKENS } from '@/catalog/di/slices/catalog-management-slice';
import { getPricingPolicyRoute } from '@/catalog/services/catalog-pricing-schemas';
import {
  createCategoryRoute,
  deleteCategoryRoute,
  updateCategoryRoute,
} from '@/catalog/services/pos-category-schemas';
import {
  deleteMenuItemRoute,
  getBranchCatalogRoute,
  updateMenuItemRoute,
  upsertModifiersRoute,
} from '@/catalog/services/pos-item-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';

// Mounts POS branch catalog read model, category CRUD, item CRUD, and modifier management routes
export function mountPosCatalogManagementRoutes(router: OpenAPIHono<AppEnv>): void {
  const manageGuard = guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:menu:manage',
    ),
  );
  const readGuard = guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:menu:manage',
      'catalog:price:update',
      'catalog:price:approve',
      'pricing:policy:manage',
    ),
  );

  router.get('/branches/:branchId/items', readGuard);
  router.get('/pricing-policy', readGuard);
  router.post('/categories', manageGuard);
  router.patch('/categories/:categoryId', manageGuard);
  router.delete('/categories/:categoryId', manageGuard);
  router.patch('/items/:itemId', manageGuard);
  router.delete('/items/:itemId', manageGuard);
  router.put('/items/:itemId/modifiers', manageGuard);

  router.openapi(getBranchCatalogRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .getPosBranchCatalog(c, c.req.valid('param')),
  );
  router.openapi(getPricingPolicyRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .getPricingPolicy(c, c.req.valid('query')),
  );
  router.openapi(createCategoryRoute, (c) =>
    c.var.di.get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER).createCategory(c, c.req.valid('json')),
  );
  router.openapi(updateCategoryRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .updateCategory(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteCategoryRoute, (c) =>
    c.var.di.get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER).deleteCategory(c, c.req.valid('param')),
  );
  router.openapi(updateMenuItemRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .updateMenuItem(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteMenuItemRoute, (c) =>
    c.var.di.get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER).deleteMenuItem(c, c.req.valid('param')),
  );
  router.openapi(upsertModifiersRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .upsertItemModifiers(c, c.req.valid('param'), c.req.valid('json')),
  );
}
