import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type CreateBrandBranchCommand,
  CreateBrandBranchCommandHandler,
  type CreateBrandBranchResult,
} from '@/brand/application/branches/create-brand-branch-command-handler';
import {
  type BrandBranchSummaryDto,
  type ListBrandBranchesQuery,
  ListBrandBranchesQueryHandler,
} from '@/brand/application/branches/list-brand-branches-query-handler';
import {
  type ListBrandsQuery,
  ListBrandsQueryHandler,
  type StorefrontBrandDto,
} from '@/brand/application/branches/list-brands-query-handler';
import {
  type ResolveBranchBySlugQuery,
  ResolveBranchBySlugQueryHandler,
  type ResolvedBranchSlugDto,
} from '@/brand/application/branches/resolve-branch-by-slug-query-handler';
import {
  type BrandStorefrontResponseDto,
  type ResolveBrandByHandleQuery,
  ResolveBrandByHandleQueryHandler,
} from '@/brand/application/branches/resolve-brand-by-handle-query-handler';
import {
  type ReviewTakeawayWhitelistCommand,
  ReviewTakeawayWhitelistCommandHandler,
} from '@/brand/application/branches/review-takeaway-whitelist-command-handler';
import {
  type UpdateBranchOperationalStatusCommand,
  UpdateBranchOperationalStatusCommandHandler,
  type UpdateBranchOperationalStatusResult,
} from '@/brand/application/branches/update-branch-operational-status-command-handler';
import {
  type UpdateBranchSettingsCommand,
  UpdateBranchSettingsCommandHandler,
} from '@/brand/application/branches/update-branch-settings-command-handler';
import { BranchCreatedEventHandler } from '@/brand/application/events/branch-created-event-handler';
import { BranchSettingsUpdatedEventHandler } from '@/brand/application/events/branch-settings-updated-event-handler';
import { BranchStatusUpdatedEventHandler } from '@/brand/application/events/branch-status-updated-event-handler';
import { TakeawayWhitelistReviewedEventHandler } from '@/brand/application/events/takeaway-whitelist-reviewed-event-handler';
import {
  BRAND_ONBOARDING_TOKENS,
  type BrandOnboardingProvides,
} from '@/brand/di/slices/brand-onboarding-slice';
import type {
  BranchCreatedPayload,
  BranchSettingsUpdatedPayload,
  BranchStatusUpdatedPayload,
  TakeawayWhitelistReviewedPayload,
} from '@/brand/domain/brand-events';
import { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreateBrandBranch: CommandSpec<CreateBrandBranchCommand, Result<CreateBrandBranchResult>>;
    UpdateBranchOperationalStatus: CommandSpec<
      UpdateBranchOperationalStatusCommand,
      Result<UpdateBranchOperationalStatusResult>
    >;
    UpdateBranchSettings: CommandSpec<UpdateBranchSettingsCommand, Result<void>>;
    ReviewTakeawayWhitelist: CommandSpec<ReviewTakeawayWhitelistCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListBrands: QuerySpec<ListBrandsQuery, StorefrontBrandDto[]>;
    ListBrandBranches: QuerySpec<ListBrandBranchesQuery, BrandBranchSummaryDto[]>;
    ResolveBrandByHandle: QuerySpec<ResolveBrandByHandleQuery, BrandStorefrontResponseDto | null>;
    ResolveBranchBySlug: QuerySpec<ResolveBranchBySlugQuery, ResolvedBranchSlugDto | null>;
  }
}

const BRAND_BRANCHES_TOKENS = {
  BRANCH_STATUS_CACHE: 'branchStatusCache',
  BRANCH_CREATED_EVENT_HANDLER: 'branchCreatedEventHandler',
  BRANCH_STATUS_UPDATED_EVENT_HANDLER: 'branchStatusUpdatedEventHandler',
  BRANCH_SETTINGS_UPDATED_EVENT_HANDLER: 'branchSettingsUpdatedEventHandler',
  TAKEAWAY_WHITELIST_REVIEWED_EVENT_HANDLER: 'takeawayWhitelistReviewedEventHandler',
  LIST_BRANDS_HANDLER: 'listBrandsHandler',
  LIST_BRAND_BRANCHES_HANDLER: 'listBrandBranchesHandler',
  RESOLVE_BRAND_BY_HANDLE_HANDLER: 'resolveBrandByHandleHandler',
  RESOLVE_BRANCH_BY_SLUG_HANDLER: 'resolveBranchBySlugHandler',
  CREATE_BRAND_BRANCH_HANDLER: 'createBrandBranchHandler',
  UPDATE_BRANCH_STATUS_HANDLER: 'updateBranchStatusHandler',
  UPDATE_BRANCH_SETTINGS_HANDLER: 'updateBranchSettingsHandler',
  REVIEW_TAKEAWAY_WHITELIST_HANDLER: 'reviewTakeawayWhitelistHandler',
} as const;

export type BrandBranchesProvides = {
  branchStatusCache: Spec<BranchStatusCache, 'singleton'>;
  branchCreatedEventHandler: Spec<BranchCreatedEventHandler, 'singleton'>;
  branchStatusUpdatedEventHandler: Spec<BranchStatusUpdatedEventHandler, 'singleton'>;
  branchSettingsUpdatedEventHandler: Spec<BranchSettingsUpdatedEventHandler, 'singleton'>;
  takeawayWhitelistReviewedEventHandler: Spec<TakeawayWhitelistReviewedEventHandler, 'singleton'>;
  listBrandsHandler: Spec<ListBrandsQueryHandler, 'singleton'>;
  listBrandBranchesHandler: Spec<ListBrandBranchesQueryHandler, 'singleton'>;
  resolveBrandByHandleHandler: WithRequirements<
    Spec<ResolveBrandByHandleQueryHandler, 'scoped'>,
    'request'
  >;
  resolveBranchBySlugHandler: WithRequirements<
    Spec<ResolveBranchBySlugQueryHandler, 'scoped'>,
    'request'
  >;
  createBrandBranchHandler: WithRequirements<
    Spec<CreateBrandBranchCommandHandler, 'scoped'>,
    'request'
  >;
  updateBranchStatusHandler: WithRequirements<
    Spec<UpdateBranchOperationalStatusCommandHandler, 'scoped'>,
    'request'
  >;
  updateBranchSettingsHandler: WithRequirements<
    Spec<UpdateBranchSettingsCommandHandler, 'scoped'>,
    'request'
  >;
  reviewTakeawayWhitelistHandler: WithRequirements<
    Spec<ReviewTakeawayWhitelistCommandHandler, 'scoped'>,
    'request'
  >;
};

// Registers storefront discovery queries, branch cache, branch event handlers, and POS branch commands
export function registerBrandBranchesBindings(
  container: Container<CoreWithBusDeps & BrandOnboardingProvides>,
): Container<CoreWithBusDeps & BrandOnboardingProvides & BrandBranchesProvides> {
  return container
    .registerClass(
      BRAND_BRANCHES_TOKENS.BRANCH_STATUS_CACHE,
      BranchStatusCache,
      [
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.BRANCH_CREATED_EVENT_HANDLER,
      BranchCreatedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.BRANCH_STATUS_UPDATED_EVENT_HANDLER,
      BranchStatusUpdatedEventHandler,
      [
        CORE_TOKENS.UOW,
        BRAND_BRANCHES_TOKENS.BRANCH_STATUS_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.BRANCH_SETTINGS_UPDATED_EVENT_HANDLER,
      BranchSettingsUpdatedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.TAKEAWAY_WHITELIST_REVIEWED_EVENT_HANDLER,
      TakeawayWhitelistReviewedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.LIST_BRANDS_HANDLER,
      ListBrandsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.LIST_BRAND_BRANCHES_HANDLER,
      ListBrandBranchesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.RESOLVE_BRAND_BY_HANDLE_HANDLER,
      ResolveBrandByHandleQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        BRAND_BRANCHES_TOKENS.BRANCH_STATUS_CACHE,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.RESOLVE_BRANCH_BY_SLUG_HANDLER,
      ResolveBranchBySlugQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        BRAND_BRANCHES_TOKENS.BRANCH_STATUS_CACHE,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.CREATE_BRAND_BRANCH_HANDLER,
      CreateBrandBranchCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_STATUS_HANDLER,
      UpdateBranchOperationalStatusCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_SETTINGS_HANDLER,
      UpdateBranchSettingsCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.REVIEW_TAKEAWAY_WHITELIST_HANDLER,
      ReviewTakeawayWhitelistCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

export function registerBrandBranchesCommands(
  c: ContextResolver<InferContextResolved<BrandBranchesProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'CreateBrandBranch',
    c.get(BRAND_BRANCHES_TOKENS.CREATE_BRAND_BRANCH_HANDLER),
    {
      requiredPermission: 'brand:branches:create',
    },
  );
  commandBus.register(
    'UpdateBranchOperationalStatus',
    c.get(BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_STATUS_HANDLER),
    {
      requiredPermission: 'branch:status:manage',
      elevatedPermission: 'platform:support:branch-override',
    },
  );
  commandBus.register(
    'UpdateBranchSettings',
    c.get(BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_SETTINGS_HANDLER),
    {
      requiredPermission: 'branch:settings:manage',
    },
  );
  commandBus.register(
    'ReviewTakeawayWhitelist',
    c.get(BRAND_BRANCHES_TOKENS.REVIEW_TAKEAWAY_WHITELIST_HANDLER),
    {
      requiredPermission: 'branch:whitelist:manage',
    },
  );
}

export function registerBrandBranchesQueries(
  c: ContextResolver<InferContextResolved<BrandBranchesProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('ListBrands', c.get(BRAND_BRANCHES_TOKENS.LIST_BRANDS_HANDLER));
  queryBus.register('ListBrandBranches', c.get(BRAND_BRANCHES_TOKENS.LIST_BRAND_BRANCHES_HANDLER));
  queryBus.register(
    'ResolveBrandByHandle',
    c.get(BRAND_BRANCHES_TOKENS.RESOLVE_BRAND_BY_HANDLE_HANDLER),
  );
  queryBus.register(
    'ResolveBranchBySlug',
    c.get(BRAND_BRANCHES_TOKENS.RESOLVE_BRANCH_BY_SLUG_HANDLER),
  );
}

export function registerBrandBranchesSubscribers(
  scope: ContextResolver<InferContextResolved<BrandBranchesProvides>>,
  bus: EventBus,
): void {
  const branchCreated = scope.get(BRAND_BRANCHES_TOKENS.BRANCH_CREATED_EVENT_HANDLER);
  const branchStatusUpdated = scope.get(BRAND_BRANCHES_TOKENS.BRANCH_STATUS_UPDATED_EVENT_HANDLER);
  const branchSettingsUpdated = scope.get(
    BRAND_BRANCHES_TOKENS.BRANCH_SETTINGS_UPDATED_EVENT_HANDLER,
  );
  const whitelistReviewed = scope.get(
    BRAND_BRANCHES_TOKENS.TAKEAWAY_WHITELIST_REVIEWED_EVENT_HANDLER,
  );
  bus.subscribe('BranchCreated', (event) =>
    branchCreated.execute(event as DomainEvent<BranchCreatedPayload>),
  );
  bus.subscribe('BranchStatusUpdated', (event) =>
    branchStatusUpdated.execute(event as DomainEvent<BranchStatusUpdatedPayload>),
  );
  bus.subscribe('BranchSettingsUpdated', (event) =>
    branchSettingsUpdated.execute(event as DomainEvent<BranchSettingsUpdatedPayload>),
  );
  bus.subscribe('TakeawayWhitelistReviewed', (event) =>
    whitelistReviewed.execute(event as DomainEvent<TakeawayWhitelistReviewedPayload>),
  );
}
