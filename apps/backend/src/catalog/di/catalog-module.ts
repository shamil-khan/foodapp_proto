import type { BrandCatalogOnboardingHandler } from '@/catalog/application/brand-catalog-onboarding-handlers';
import type { BranchCatalogSyncSaga } from '@/catalog/application/brand-catalog-sync-saga';
import { registerCatalogBindings } from '@/catalog/di/catalog-registrations';
import {
  CATALOG_TOKENS,
  type CatalogProvides,
  type CatalogResolved,
} from '@/catalog/di/catalog-tokens';
import { catalogRoutes, posCatalogRoutes } from '@/catalog/services/catalog-routes';
import { defineBoundedContext } from '@/core/di/core-container';

export type { CatalogProvides, CatalogResolved };

export const catalogModule = defineBoundedContext<CatalogProvides, CatalogResolved>({
  name: 'Catalog',
  commandDeps: [
    CATALOG_TOKENS.UPSERT_PRICING_POLICY_HANDLER,
    CATALOG_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER,
    CATALOG_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER,
    CATALOG_TOKENS.CREATE_MENU_CATEGORY_HANDLER,
    CATALOG_TOKENS.UPDATE_MENU_CATEGORY_HANDLER,
    CATALOG_TOKENS.DELETE_MENU_CATEGORY_HANDLER,
    CATALOG_TOKENS.CREATE_MENU_ITEM_HANDLER,
    CATALOG_TOKENS.UPDATE_MENU_ITEM_HANDLER,
    CATALOG_TOKENS.DELETE_MENU_ITEM_HANDLER,
    CATALOG_TOKENS.UPSERT_ITEM_MODIFIERS_HANDLER,
    CATALOG_TOKENS.UPDATE_ITEM_PRICE_HANDLER,
  ],
  queryDeps: [
    CATALOG_TOKENS.DISCOVER_DISHES_HANDLER,
    CATALOG_TOKENS.GET_MENU_SNAPSHOT_HANDLER,
    CATALOG_TOKENS.LIST_BRAND_CATEGORIES_HANDLER,
    CATALOG_TOKENS.GET_POS_BRANCH_CATALOG_HANDLER,
    CATALOG_TOKENS.GET_PRICING_POLICY_HANDLER,
  ],
  module: registerCatalogBindings,
  commands: (c, commandBus) => {
    commandBus.register(
      'UpsertPricingPolicy',
      c.get(CATALOG_TOKENS.UPSERT_PRICING_POLICY_HANDLER),
      {
        requiredPermission: 'pricing:policy:manage',
      },
    );
    commandBus.register(
      'UpsertBranchMenuOverride',
      c.get(CATALOG_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER),
    );
    commandBus.register(
      'ReviewPriceOverride',
      c.get(CATALOG_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER),
      {
        requiredPermission: 'catalog:price:approve',
      },
    );
    commandBus.register('CreateMenuCategory', c.get(CATALOG_TOKENS.CREATE_MENU_CATEGORY_HANDLER));
    commandBus.register('UpdateMenuCategory', c.get(CATALOG_TOKENS.UPDATE_MENU_CATEGORY_HANDLER));
    commandBus.register('DeleteMenuCategory', c.get(CATALOG_TOKENS.DELETE_MENU_CATEGORY_HANDLER));
    commandBus.register('CreateMenuItem', c.get(CATALOG_TOKENS.CREATE_MENU_ITEM_HANDLER));
    commandBus.register('UpdateMenuItem', c.get(CATALOG_TOKENS.UPDATE_MENU_ITEM_HANDLER));
    commandBus.register('DeleteMenuItem', c.get(CATALOG_TOKENS.DELETE_MENU_ITEM_HANDLER));
    commandBus.register('UpsertItemModifiers', c.get(CATALOG_TOKENS.UPSERT_ITEM_MODIFIERS_HANDLER));
    commandBus.register('UpdateMenuItemPrice', c.get(CATALOG_TOKENS.UPDATE_ITEM_PRICE_HANDLER), {
      requiredPermission: 'catalog:price:update',
    });
  },
  queries: (c, queryBus) => {
    queryBus.register('DiscoverDishes', c.get(CATALOG_TOKENS.DISCOVER_DISHES_HANDLER));
    queryBus.register('GetBranchMenuSnapshot', c.get(CATALOG_TOKENS.GET_MENU_SNAPSHOT_HANDLER));
    queryBus.register('ListBrandCategories', c.get(CATALOG_TOKENS.LIST_BRAND_CATEGORIES_HANDLER));
    queryBus.register('GetPosBranchCatalog', c.get(CATALOG_TOKENS.GET_POS_BRANCH_CATALOG_HANDLER));
    queryBus.register('GetPricingPolicy', c.get(CATALOG_TOKENS.GET_PRICING_POLICY_HANDLER));
  },
  subscribers: (scope, bus) => {
    scope.get<BrandCatalogOnboardingHandler>(CATALOG_TOKENS.BRAND_ONBOARDING_HANDLER).register(bus);
    scope.get<BranchCatalogSyncSaga>(CATALOG_TOKENS.BRANCH_SYNC_SAGA).register(bus);
  },
  routes: () => [
    {
      basePath: '/api/catalog',
      router: catalogRoutes,
    },
    {
      basePath: '/api/pos/catalog',
      router: posCatalogRoutes,
    },
  ],
});
