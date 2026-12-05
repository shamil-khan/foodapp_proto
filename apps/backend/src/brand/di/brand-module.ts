import type { Spec, WithRequirements } from '@inferdi/inferdi';
import {
  CreateRestaurantByAdminHandler,
  UpdateRestaurantStatusByAdminHandler,
} from '@/brand/application/admin-brand-commands';
import {
  CreateBrandBranchHandler,
  RegisterBrandHandler,
  ReviewTakeawayWhitelistHandler,
  UpdateBranchOperationalStatusHandler,
  UpdateBranchSettingsHandler,
} from '@/brand/application/brand-commands';
import { BrandOnboardingSaga } from '@/brand/application/brand-onboarding-saga';
import {
  ListAdminBrandsHandler,
  ListBrandBranchesHandler,
  ListBrandsHandler,
  ResolveBranchBySlugHandler,
  ResolveBrandByHandleHandler,
} from '@/brand/application/queries';
import { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import { BrandController } from '@/brand/services/brand-controller';
import { adminBrandRoutes, brandRoutes, posBrandRoutes } from '@/brand/services/brand-routes';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';

const BRAND_TOKENS = {
  BRANCH_STATUS_CACHE: 'branchStatusCache',
  ONBOARDING_SAGA: 'brandOnboardingSaga',
  LIST_BRANDS_HANDLER: 'listBrandsHandler',
  LIST_ADMIN_BRANDS_HANDLER: 'listAdminBrandsHandler',
  LIST_BRAND_BRANCHES_HANDLER: 'listBrandBranchesHandler',
  RESOLVE_BRAND_BY_HANDLE_HANDLER: 'resolveBrandByHandleHandler',
  RESOLVE_BRANCH_BY_SLUG_HANDLER: 'resolveBranchBySlugHandler',
  REGISTER_BRAND_HANDLER: 'registerBrandHandler',
  CREATE_BRAND_BRANCH_HANDLER: 'createBrandBranchHandler',
  UPDATE_BRANCH_STATUS_HANDLER: 'updateBranchStatusHandler',
  UPDATE_BRANCH_SETTINGS_HANDLER: 'updateBranchSettingsHandler',
  REVIEW_TAKEAWAY_WHITELIST_HANDLER: 'reviewTakeawayWhitelistHandler',
  CREATE_RESTAURANT_BY_ADMIN_HANDLER: 'createRestaurantByAdminHandler',
  UPDATE_RESTAURANT_STATUS_BY_ADMIN_HANDLER: 'updateRestaurantStatusByAdminHandler',
  CONTROLLER: 'brandController',
} as const;

export type BrandProvides = {
  branchStatusCache: Spec<BranchStatusCache, 'singleton'>;
  brandOnboardingSaga: Spec<BrandOnboardingSaga, 'singleton'>;
  listBrandsHandler: Spec<ListBrandsHandler, 'singleton'>;
  listAdminBrandsHandler: Spec<ListAdminBrandsHandler, 'singleton'>;
  listBrandBranchesHandler: Spec<ListBrandBranchesHandler, 'singleton'>;
  resolveBrandByHandleHandler: WithRequirements<
    Spec<ResolveBrandByHandleHandler, 'scoped'>,
    'request'
  >;
  resolveBranchBySlugHandler: WithRequirements<
    Spec<ResolveBranchBySlugHandler, 'scoped'>,
    'request'
  >;
  registerBrandHandler: WithRequirements<Spec<RegisterBrandHandler, 'scoped'>, 'request'>;
  createBrandBranchHandler: WithRequirements<Spec<CreateBrandBranchHandler, 'scoped'>, 'request'>;
  updateBranchStatusHandler: WithRequirements<
    Spec<UpdateBranchOperationalStatusHandler, 'scoped'>,
    'request'
  >;
  updateBranchSettingsHandler: WithRequirements<
    Spec<UpdateBranchSettingsHandler, 'scoped'>,
    'request'
  >;
  reviewTakeawayWhitelistHandler: WithRequirements<
    Spec<ReviewTakeawayWhitelistHandler, 'scoped'>,
    'request'
  >;
  createRestaurantByAdminHandler: WithRequirements<
    Spec<CreateRestaurantByAdminHandler, 'scoped'>,
    'request'
  >;
  updateRestaurantStatusByAdminHandler: WithRequirements<
    Spec<UpdateRestaurantStatusByAdminHandler, 'scoped'>,
    'request'
  >;
  brandController: WithRequirements<Spec<BrandController, 'scoped'>, 'log' | 'request'>;
};

export type BrandResolved = {
  listBrandsHandler: ListBrandsHandler;
  listAdminBrandsHandler: ListAdminBrandsHandler;
  listBrandBranchesHandler: ListBrandBranchesHandler;
  resolveBrandByHandleHandler: ResolveBrandByHandleHandler;
  resolveBranchBySlugHandler: ResolveBranchBySlugHandler;
  registerBrandHandler: RegisterBrandHandler;
  createBrandBranchHandler: CreateBrandBranchHandler;
  updateBranchStatusHandler: UpdateBranchOperationalStatusHandler;
  updateBranchSettingsHandler: UpdateBranchSettingsHandler;
  reviewTakeawayWhitelistHandler: ReviewTakeawayWhitelistHandler;
  createRestaurantByAdminHandler: CreateRestaurantByAdminHandler;
  updateRestaurantStatusByAdminHandler: UpdateRestaurantStatusByAdminHandler;
};

export const brandModule = defineBoundedContext<BrandProvides, BrandResolved>({
  name: 'Brand',
  commandDeps: [
    BRAND_TOKENS.REGISTER_BRAND_HANDLER,
    BRAND_TOKENS.CREATE_BRAND_BRANCH_HANDLER,
    BRAND_TOKENS.UPDATE_BRANCH_STATUS_HANDLER,
    BRAND_TOKENS.UPDATE_BRANCH_SETTINGS_HANDLER,
    BRAND_TOKENS.REVIEW_TAKEAWAY_WHITELIST_HANDLER,
    BRAND_TOKENS.CREATE_RESTAURANT_BY_ADMIN_HANDLER,
    BRAND_TOKENS.UPDATE_RESTAURANT_STATUS_BY_ADMIN_HANDLER,
  ],
  queryDeps: [
    BRAND_TOKENS.LIST_BRANDS_HANDLER,
    BRAND_TOKENS.LIST_ADMIN_BRANDS_HANDLER,
    BRAND_TOKENS.LIST_BRAND_BRANCHES_HANDLER,
    BRAND_TOKENS.RESOLVE_BRAND_BY_HANDLE_HANDLER,
    BRAND_TOKENS.RESOLVE_BRANCH_BY_SLUG_HANDLER,
  ],
  module: (container) =>
    container
      .registerClass(
        BRAND_TOKENS.BRANCH_STATUS_CACHE,
        BranchStatusCache,
        [
          CORE_TOKENS.REDIS,
        ],
        'singleton',
      )
      .registerClass(
        BRAND_TOKENS.ONBOARDING_SAGA,
        BrandOnboardingSaga,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.SAGA_REPO,
        ],
        'singleton',
      )
      .registerClass(
        BRAND_TOKENS.LIST_BRANDS_HANDLER,
        ListBrandsHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        BRAND_TOKENS.LIST_ADMIN_BRANDS_HANDLER,
        ListAdminBrandsHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        BRAND_TOKENS.LIST_BRAND_BRANCHES_HANDLER,
        ListBrandBranchesHandler,
        [
          CORE_TOKENS.READ_REPO,
        ],
        'singleton',
      )
      .registerClass(
        BRAND_TOKENS.RESOLVE_BRAND_BY_HANDLE_HANDLER,
        ResolveBrandByHandleHandler,
        [
          CORE_TOKENS.READ_REPO,
          BRAND_TOKENS.BRANCH_STATUS_CACHE,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.RESOLVE_BRANCH_BY_SLUG_HANDLER,
        ResolveBranchBySlugHandler,
        [
          CORE_TOKENS.READ_REPO,
          BRAND_TOKENS.BRANCH_STATUS_CACHE,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.REGISTER_BRAND_HANDLER,
        RegisterBrandHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.CREATE_BRAND_BRANCH_HANDLER,
        CreateBrandBranchHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )

      .registerClass(
        BRAND_TOKENS.UPDATE_BRANCH_STATUS_HANDLER,
        UpdateBranchOperationalStatusHandler,
        [
          CORE_TOKENS.UOW,
          BRAND_TOKENS.BRANCH_STATUS_CACHE,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.UPDATE_BRANCH_SETTINGS_HANDLER,
        UpdateBranchSettingsHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.REVIEW_TAKEAWAY_WHITELIST_HANDLER,
        ReviewTakeawayWhitelistHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.CREATE_RESTAURANT_BY_ADMIN_HANDLER,
        CreateRestaurantByAdminHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.UPDATE_RESTAURANT_STATUS_BY_ADMIN_HANDLER,
        UpdateRestaurantStatusByAdminHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        BRAND_TOKENS.CONTROLLER,
        BrandController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    commandBus.register('RegisterBrand', c.get(BRAND_TOKENS.REGISTER_BRAND_HANDLER));
    commandBus.register('CreateBrandBranch', c.get(BRAND_TOKENS.CREATE_BRAND_BRANCH_HANDLER), {
      requiredPermission: 'brand:branches:create',
    });
    commandBus.register(
      'UpdateBranchOperationalStatus',
      c.get(BRAND_TOKENS.UPDATE_BRANCH_STATUS_HANDLER),
      {
        requiredPermission: 'branch:status:manage',
      },
    );
    commandBus.register(
      'UpdateBranchSettings',
      c.get(BRAND_TOKENS.UPDATE_BRANCH_SETTINGS_HANDLER),
      {
        requiredPermission: 'branch:settings:manage',
      },
    );
    commandBus.register(
      'ReviewTakeawayWhitelist',
      c.get(BRAND_TOKENS.REVIEW_TAKEAWAY_WHITELIST_HANDLER),
      {
        requiredPermission: 'branch:whitelist:manage',
      },
    );
    commandBus.register(
      'CreateRestaurantByAdmin',
      c.get(BRAND_TOKENS.CREATE_RESTAURANT_BY_ADMIN_HANDLER),
      {
        requiredPermission: 'platform:restaurants:manage',
      },
    );
    commandBus.register(
      'UpdateRestaurantStatusByAdmin',
      c.get(BRAND_TOKENS.UPDATE_RESTAURANT_STATUS_BY_ADMIN_HANDLER),
      {
        requiredPermission: 'platform:restaurants:manage',
      },
    );
  },
  queries: (c, queryBus) => {
    queryBus.register('ListBrands', c.get(BRAND_TOKENS.LIST_BRANDS_HANDLER));
    queryBus.register('ListAdminBrands', c.get(BRAND_TOKENS.LIST_ADMIN_BRANDS_HANDLER), {
      requiredPermission: 'platform:restaurants:manage',
    });
    queryBus.register('ListBrandBranches', c.get(BRAND_TOKENS.LIST_BRAND_BRANCHES_HANDLER));
    queryBus.register('ResolveBrandByHandle', c.get(BRAND_TOKENS.RESOLVE_BRAND_BY_HANDLE_HANDLER));
    queryBus.register('ResolveBranchBySlug', c.get(BRAND_TOKENS.RESOLVE_BRANCH_BY_SLUG_HANDLER));
  },
  subscribers: (scope, bus) => {
    scope.get<BrandOnboardingSaga>(BRAND_TOKENS.ONBOARDING_SAGA).register(bus);
  },
  routes: () => [
    {
      basePath: '/api/brands',
      router: brandRoutes,
    },
    {
      basePath: '/api/pos/brands',
      router: posBrandRoutes,
    },
    {
      basePath: '/api/admin',
      router: adminBrandRoutes,
    },
  ],
});
