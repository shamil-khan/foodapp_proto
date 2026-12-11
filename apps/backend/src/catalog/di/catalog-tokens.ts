import type { Spec, WithRequirements } from '@inferdi/inferdi';
import type { BrandCatalogOnboardingHandler } from '@/catalog/application/brand-catalog-onboarding-handlers';
import type { BranchCatalogSyncSaga } from '@/catalog/application/brand-catalog-sync-saga';
import type { UpdateMenuItemPriceHandler } from '@/catalog/application/commands';
import type { CreateMenuCategoryHandler } from '@/catalog/application/create-menu-category-command';
import type { CreateMenuItemHandler } from '@/catalog/application/create-menu-item-command';
import type { DeleteMenuCategoryHandler } from '@/catalog/application/delete-menu-category-command';
import type { DeleteMenuItemHandler } from '@/catalog/application/delete-menu-item-command';
import type {
  GetPosBranchCatalogHandler,
  GetPricingPolicyHandler,
} from '@/catalog/application/pos-catalog-queries';
import type { UpsertPricingPolicyHandler } from '@/catalog/application/pricing-policy-commands';
import type {
  DiscoverDishesHandler,
  GetBranchMenuSnapshotHandler,
  ListBrandCategoriesHandler,
} from '@/catalog/application/queries';
import type { ReviewPriceOverrideHandler } from '@/catalog/application/review-price-override-command';
import type { UpdateMenuCategoryHandler } from '@/catalog/application/update-menu-category-command';
import type { UpdateMenuItemHandler } from '@/catalog/application/update-menu-item-command';
import type { UpsertBranchMenuOverrideHandler } from '@/catalog/application/upsert-branch-menu-override-command';
import type { UpsertItemModifiersHandler } from '@/catalog/application/upsert-item-modifiers-command';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { CatalogController } from '@/catalog/services/catalog-controller';
import type { PosCatalogController } from '@/catalog/services/pos-catalog-controller';

export const CATALOG_TOKENS = {
  REPO: 'catalogRepo',
  BRAND_ONBOARDING_HANDLER: 'brandCatalogOnboardingHandler',
  BRANCH_SYNC_SAGA: 'branchCatalogSyncSaga',
  DISCOVER_DISHES_HANDLER: 'discoverDishesHandler',
  GET_MENU_SNAPSHOT_HANDLER: 'getMenuSnapshotHandler',
  LIST_BRAND_CATEGORIES_HANDLER: 'listBrandCategoriesHandler',
  GET_POS_BRANCH_CATALOG_HANDLER: 'getPosBranchCatalogHandler',
  GET_PRICING_POLICY_HANDLER: 'getPricingPolicyHandler',
  UPSERT_PRICING_POLICY_HANDLER: 'upsertPricingPolicyHandler',
  UPSERT_BRANCH_MENU_OVERRIDE_HANDLER: 'upsertBranchMenuOverrideHandler',
  REVIEW_PRICE_OVERRIDE_HANDLER: 'reviewPriceOverrideHandler',
  CREATE_MENU_CATEGORY_HANDLER: 'createMenuCategoryHandler',
  UPDATE_MENU_CATEGORY_HANDLER: 'updateMenuCategoryHandler',
  DELETE_MENU_CATEGORY_HANDLER: 'deleteMenuCategoryHandler',
  CREATE_MENU_ITEM_HANDLER: 'createMenuItemHandler',
  UPDATE_MENU_ITEM_HANDLER: 'updateMenuItemHandler',
  DELETE_MENU_ITEM_HANDLER: 'deleteMenuItemHandler',
  UPSERT_ITEM_MODIFIERS_HANDLER: 'upsertItemModifiersHandler',
  UPDATE_ITEM_PRICE_HANDLER: 'updateItemPriceHandler',
  CONTROLLER: 'catalogController',
  POS_CONTROLLER: 'posCatalogController',
} as const;

export type CatalogProvides = {
  catalogRepo: Spec<CatalogRepository, 'singleton'>;
  brandCatalogOnboardingHandler: Spec<BrandCatalogOnboardingHandler, 'singleton'>;
  branchCatalogSyncSaga: Spec<BranchCatalogSyncSaga, 'singleton'>;
  discoverDishesHandler: Spec<DiscoverDishesHandler, 'singleton'>;
  getMenuSnapshotHandler: Spec<GetBranchMenuSnapshotHandler, 'singleton'>;
  listBrandCategoriesHandler: Spec<ListBrandCategoriesHandler, 'singleton'>;
  getPosBranchCatalogHandler: WithRequirements<
    Spec<GetPosBranchCatalogHandler, 'scoped'>,
    'request'
  >;
  getPricingPolicyHandler: WithRequirements<Spec<GetPricingPolicyHandler, 'scoped'>, 'request'>;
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
  createMenuCategoryHandler: WithRequirements<Spec<CreateMenuCategoryHandler, 'scoped'>, 'request'>;
  updateMenuCategoryHandler: WithRequirements<Spec<UpdateMenuCategoryHandler, 'scoped'>, 'request'>;
  deleteMenuCategoryHandler: WithRequirements<Spec<DeleteMenuCategoryHandler, 'scoped'>, 'request'>;
  createMenuItemHandler: WithRequirements<Spec<CreateMenuItemHandler, 'scoped'>, 'request'>;
  updateMenuItemHandler: WithRequirements<Spec<UpdateMenuItemHandler, 'scoped'>, 'request'>;
  deleteMenuItemHandler: WithRequirements<Spec<DeleteMenuItemHandler, 'scoped'>, 'request'>;
  upsertItemModifiersHandler: WithRequirements<
    Spec<UpsertItemModifiersHandler, 'scoped'>,
    'request'
  >;
  updateItemPriceHandler: WithRequirements<Spec<UpdateMenuItemPriceHandler, 'scoped'>, 'request'>;
  catalogController: WithRequirements<Spec<CatalogController, 'scoped'>, 'log' | 'request'>;
  posCatalogController: WithRequirements<Spec<PosCatalogController, 'scoped'>, 'log' | 'request'>;
};

export type CatalogResolved = {
  brandCatalogOnboardingHandler: BrandCatalogOnboardingHandler;
  branchCatalogSyncSaga: BranchCatalogSyncSaga;
  discoverDishesHandler: DiscoverDishesHandler;
  getMenuSnapshotHandler: GetBranchMenuSnapshotHandler;
  listBrandCategoriesHandler: ListBrandCategoriesHandler;
  getPosBranchCatalogHandler: GetPosBranchCatalogHandler;
  getPricingPolicyHandler: GetPricingPolicyHandler;
  upsertPricingPolicyHandler: UpsertPricingPolicyHandler;
  upsertBranchMenuOverrideHandler: UpsertBranchMenuOverrideHandler;
  reviewPriceOverrideHandler: ReviewPriceOverrideHandler;
  createMenuCategoryHandler: CreateMenuCategoryHandler;
  updateMenuCategoryHandler: UpdateMenuCategoryHandler;
  deleteMenuCategoryHandler: DeleteMenuCategoryHandler;
  createMenuItemHandler: CreateMenuItemHandler;
  updateMenuItemHandler: UpdateMenuItemHandler;
  deleteMenuItemHandler: DeleteMenuItemHandler;
  upsertItemModifiersHandler: UpsertItemModifiersHandler;
  updateItemPriceHandler: UpdateMenuItemPriceHandler;
  posCatalogController: PosCatalogController;
};
