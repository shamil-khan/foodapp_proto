import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { BrandCatalogOnboardingHandler } from '@/catalog/application/brand-catalog-onboarding-handlers';
import { BranchCatalogSyncSaga } from '@/catalog/application/brand-catalog-sync-saga';
import { UpdateMenuItemPriceHandler } from '@/catalog/application/commands';
import {
  CreateMenuItemHandler,
  ReviewPriceOverrideHandler,
  UpsertBranchMenuOverrideHandler,
  UpsertPricingPolicyHandler,
} from '@/catalog/application/pricing-policy-commands';
import {
  DiscoverUkDishesHandler,
  GetBranchMenuSnapshotHandler,
  ListBrandCategoriesHandler,
} from '@/catalog/application/queries';
import { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import { CatalogController } from '@/catalog/services/catalog-controller';
import { catalogRoutes, posCatalogRoutes } from '@/catalog/services/catalog-routes';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';

const CATALOG_TOKENS = {
  REPO: 'catalogRepo',
  BRAND_ONBOARDING_HANDLER: 'brandCatalogOnboardingHandler',
  BRANCH_SYNC_SAGA: 'branchCatalogSyncSaga',
  DISCOVER_UK_DISHES_HANDLER: 'discoverUkDishesHandler',
  GET_MENU_SNAPSHOT_HANDLER: 'getMenuSnapshotHandler',
  LIST_BRAND_CATEGORIES_HANDLER: 'listBrandCategoriesHandler',
  UPSERT_PRICING_POLICY_HANDLER: 'upsertPricingPolicyHandler',
  UPSERT_BRANCH_MENU_OVERRIDE_HANDLER: 'upsertBranchMenuOverrideHandler',
  REVIEW_PRICE_OVERRIDE_HANDLER: 'reviewPriceOverrideHandler',
  CREATE_MENU_ITEM_HANDLER: 'createMenuItemHandler',
  UPDATE_ITEM_PRICE_HANDLER: 'updateItemPriceHandler',
  CONTROLLER: 'catalogController',
} as const;

export type CatalogProvides = {
  catalogRepo: Spec<CatalogRepository, 'singleton'>;
  brandCatalogOnboardingHandler: Spec<BrandCatalogOnboardingHandler, 'singleton'>;
  branchCatalogSyncSaga: Spec<BranchCatalogSyncSaga, 'singleton'>;
  discoverUkDishesHandler: Spec<DiscoverUkDishesHandler, 'singleton'>;
  getMenuSnapshotHandler: Spec<GetBranchMenuSnapshotHandler, 'singleton'>;
  listBrandCategoriesHandler: Spec<ListBrandCategoriesHandler, 'singleton'>;
  upsertPricingPolicyHandler: WithRequirements<
    Spec<UpsertPricingPolicyHandler, 'scoped'>,
    'request'
  >;
  upsertBranchMenuOverrideHandler: WithRequirements<
    Spec<UpsertBranchMenuOverrideHandler, 'scoped'>,
    'request'
  >;
  reviewPriceOverrideHandler: WithRequirements<
    Spec<ReviewPriceOverrideHandler, 'scoped'>,
    'request'
  >;
  createMenuItemHandler: WithRequirements<Spec<CreateMenuItemHandler, 'scoped'>, 'request'>;
  updateItemPriceHandler: WithRequirements<Spec<UpdateMenuItemPriceHandler, 'scoped'>, 'request'>;
  catalogController: WithRequirements<Spec<CatalogController, 'scoped'>, 'log' | 'request'>;
};

export type CatalogResolved = {
  discoverUkDishesHandler: DiscoverUkDishesHandler;
  getMenuSnapshotHandler: GetBranchMenuSnapshotHandler;
  listBrandCategoriesHandler: ListBrandCategoriesHandler;
  upsertPricingPolicyHandler: UpsertPricingPolicyHandler;
  upsertBranchMenuOverrideHandler: UpsertBranchMenuOverrideHandler;
  reviewPriceOverrideHandler: ReviewPriceOverrideHandler;
  createMenuItemHandler: CreateMenuItemHandler;
  updateItemPriceHandler: UpdateMenuItemPriceHandler;
};

export const catalogModule = defineBoundedContext<CatalogProvides, CatalogResolved>({
  name: 'Catalog',
  commandDeps: [
    CATALOG_TOKENS.UPSERT_PRICING_POLICY_HANDLER,
    CATALOG_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER,
    CATALOG_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER,
    CATALOG_TOKENS.CREATE_MENU_ITEM_HANDLER,
    CATALOG_TOKENS.UPDATE_ITEM_PRICE_HANDLER,
  ],
  queryDeps: [
    CATALOG_TOKENS.DISCOVER_UK_DISHES_HANDLER,
    CATALOG_TOKENS.GET_MENU_SNAPSHOT_HANDLER,
    CATALOG_TOKENS.LIST_BRAND_CATEGORIES_HANDLER,
  ],
  module: (container) =>
    container
      .registerClass(
        CATALOG_TOKENS.REPO,
        CatalogRepository,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        CATALOG_TOKENS.BRAND_ONBOARDING_HANDLER,
        BrandCatalogOnboardingHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
        ],
        'singleton',
      )
      .registerClass(
        CATALOG_TOKENS.BRANCH_SYNC_SAGA,
        BranchCatalogSyncSaga,
        [
          CORE_TOKENS.UOW,
          CATALOG_TOKENS.REPO,
          CORE_TOKENS.REDIS,
          CORE_TOKENS.SAGA_REPO,
        ],
        'singleton',
      )
      .registerClass(
        CATALOG_TOKENS.DISCOVER_UK_DISHES_HANDLER,
        DiscoverUkDishesHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        CATALOG_TOKENS.GET_MENU_SNAPSHOT_HANDLER,
        GetBranchMenuSnapshotHandler,
        [
          CATALOG_TOKENS.REPO,
          CORE_TOKENS.REDIS,
        ],
        'singleton',
      )
      .registerClass(
        CATALOG_TOKENS.LIST_BRAND_CATEGORIES_HANDLER,
        ListBrandCategoriesHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        CATALOG_TOKENS.UPSERT_PRICING_POLICY_HANDLER,
        UpsertPricingPolicyHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )

      .registerClass(
        CATALOG_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER,
        UpsertBranchMenuOverrideHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        CATALOG_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER,
        ReviewPriceOverrideHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        CATALOG_TOKENS.CREATE_MENU_ITEM_HANDLER,
        CreateMenuItemHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        CATALOG_TOKENS.UPDATE_ITEM_PRICE_HANDLER,
        UpdateMenuItemPriceHandler,
        [
          CATALOG_TOKENS.REPO,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        CATALOG_TOKENS.CONTROLLER,
        CatalogController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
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
    commandBus.register('CreateMenuItem', c.get(CATALOG_TOKENS.CREATE_MENU_ITEM_HANDLER), {
      requiredPermission: 'catalog:items:manage',
    });
    commandBus.register('UpdateMenuItemPrice', c.get(CATALOG_TOKENS.UPDATE_ITEM_PRICE_HANDLER), {
      requiredPermission: 'catalog:price:update',
    });
  },
  queries: (c, queryBus) => {
    queryBus.register('DiscoverUkDishes', c.get(CATALOG_TOKENS.DISCOVER_UK_DISHES_HANDLER));
    queryBus.register('GetBranchMenuSnapshot', c.get(CATALOG_TOKENS.GET_MENU_SNAPSHOT_HANDLER));
    queryBus.register('ListBrandCategories', c.get(CATALOG_TOKENS.LIST_BRAND_CATEGORIES_HANDLER));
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
