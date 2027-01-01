import type { OpenAPIHono } from '@hono/zod-openapi';
import { CATALOG_MANAGEMENT_TOKENS } from '@/catalog/di/slices/catalog-management-slice';
import {
  createBrandDiscountPresetRoute,
  deleteBrandDiscountPresetRoute,
  getPricingPolicyRoute,
  listBrandDiscountPresetsRoute,
  updateBrandDiscountPresetRoute,
} from '@/catalog/services/catalog-pricing-schemas';
import {
  createCategoryRoute,
  deleteCategoryRoute,
  updateCategoryRoute,
} from '@/catalog/services/pos-category-schemas';
import {
  deleteCatalogItemRoute,
  getBranchCatalogRoute,
  updateCatalogItemRoute,
  upsertModifiersRoute,
} from '@/catalog/services/pos-item-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';

// Mounts POS branch catalog read model, category CRUD, item CRUD, and modifier management routes
export function mountPosCatalogManagementRoutes(router: OpenAPIHono<AppEnv>): void {
  const createGuard = guard(
    AuthPolicy.brandOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:item:create',
    ),
  );
  const updateGuard = guard(
    AuthPolicy.brandOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:item:update',
    ),
  );
  const deleteGuard = guard(
    AuthPolicy.brandOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:item:delete',
    ),
  );
  const readGuard = guard(
    AuthPolicy.brandOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:item:read',
      'catalog:item:create',
      'catalog:item:update',
      'catalog:price:update',
      'catalog:price:review',
      'catalog:policy:update',
    ),
  );

  router.get('/branches/:branchId/items', readGuard);
  const policyGuard = guard(
    AuthPolicy.brandOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:policy:update',
    ),
  );
  router.get('/pricing-policy', readGuard);
  router.get('/discount-presets', readGuard);
  router.post('/discount-presets', policyGuard);
  router.patch('/discount-presets/:presetId', policyGuard);
  router.delete('/discount-presets/:presetId', policyGuard);
  router.post('/categories', createGuard);
  router.patch('/categories/:categoryId', updateGuard);
  router.delete('/categories/:categoryId', deleteGuard);
  router.patch('/items/:itemId', updateGuard);
  router.delete('/items/:itemId', deleteGuard);
  router.put('/items/:itemId/modifiers', updateGuard);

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
  router.openapi(listBrandDiscountPresetsRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .listBrandDiscountPresets(c, c.req.valid('query')),
  );
  router.openapi(createBrandDiscountPresetRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .createBrandDiscountPreset(c, c.req.valid('json')),
  );
  router.openapi(updateBrandDiscountPresetRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .updateBrandDiscountPreset(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteBrandDiscountPresetRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .deleteBrandDiscountPreset(c, c.req.valid('param')),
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
  router.openapi(updateCatalogItemRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .updateCatalogItem(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteCatalogItemRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .deleteCatalogItem(c, c.req.valid('param')),
  );
  router.openapi(upsertModifiersRoute, (c) =>
    c.var.di
      .get(CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER)
      .upsertItemModifiers(c, c.req.valid('param'), c.req.valid('json')),
  );
}
