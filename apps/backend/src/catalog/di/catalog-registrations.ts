import type { Container } from '@inferdi/inferdi';
import { BrandCatalogOnboardingHandler } from '@/catalog/application/brand-catalog-onboarding-handlers';
import { BranchCatalogSyncSaga } from '@/catalog/application/brand-catalog-sync-saga';
import { UpdateMenuItemPriceHandler } from '@/catalog/application/commands';
import { CreateMenuCategoryHandler } from '@/catalog/application/create-menu-category-command';
import { CreateMenuItemHandler } from '@/catalog/application/create-menu-item-command';
import { DeleteMenuCategoryHandler } from '@/catalog/application/delete-menu-category-command';
import { DeleteMenuItemHandler } from '@/catalog/application/delete-menu-item-command';
import {
  GetPosBranchCatalogHandler,
  GetPricingPolicyHandler,
} from '@/catalog/application/pos-catalog-queries';
import { UpsertPricingPolicyHandler } from '@/catalog/application/pricing-policy-commands';
import {
  DiscoverDishesHandler,
  GetBranchMenuSnapshotHandler,
  ListBrandCategoriesHandler,
} from '@/catalog/application/queries';
import { ReviewPriceOverrideHandler } from '@/catalog/application/review-price-override-command';
import { UpdateMenuCategoryHandler } from '@/catalog/application/update-menu-category-command';
import { UpdateMenuItemHandler } from '@/catalog/application/update-menu-item-command';
import { UpsertBranchMenuOverrideHandler } from '@/catalog/application/upsert-branch-menu-override-command';
import { UpsertItemModifiersHandler } from '@/catalog/application/upsert-item-modifiers-command';
import { CATALOG_TOKENS, type CatalogProvides } from '@/catalog/di/catalog-tokens';
import { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import { CatalogController } from '@/catalog/services/catalog-controller';
import { PosCatalogController } from '@/catalog/services/pos-catalog-controller';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-container';

export function registerCatalogBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & CatalogProvides> {
  return container
    .registerClass(
      CATALOG_TOKENS.REPO,
      CatalogRepository,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_TOKENS.BRAND_ONBOARDING_HANDLER,
      BrandCatalogOnboardingHandler,
      [
        CORE_TOKENS.UOW,
        CATALOG_TOKENS.REPO,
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
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_TOKENS.DISCOVER_DISHES_HANDLER,
      DiscoverDishesHandler,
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
      CATALOG_TOKENS.GET_POS_BRANCH_CATALOG_HANDLER,
      GetPosBranchCatalogHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.GET_PRICING_POLICY_HANDLER,
      GetPricingPolicyHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.UPSERT_PRICING_POLICY_HANDLER,
      UpsertPricingPolicyHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER,
      UpsertBranchMenuOverrideHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER,
      ReviewPriceOverrideHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.CREATE_MENU_CATEGORY_HANDLER,
      CreateMenuCategoryHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.UPDATE_MENU_CATEGORY_HANDLER,
      UpdateMenuCategoryHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.DELETE_MENU_CATEGORY_HANDLER,
      DeleteMenuCategoryHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.CREATE_MENU_ITEM_HANDLER,
      CreateMenuItemHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.UPDATE_MENU_ITEM_HANDLER,
      UpdateMenuItemHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.DELETE_MENU_ITEM_HANDLER,
      DeleteMenuItemHandler,
      [
        CATALOG_TOKENS.REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_TOKENS.UPSERT_ITEM_MODIFIERS_HANDLER,
      UpsertItemModifiersHandler,
      [
        CATALOG_TOKENS.REPO,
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
    )
    .registerClass(
      CATALOG_TOKENS.POS_CONTROLLER,
      PosCatalogController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}
