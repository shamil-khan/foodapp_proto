import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type CreateBrandBranchCommand,
  CreateBrandBranchCommandHandler,
  type CreateBrandBranchResult,
} from '@/brand/application/branches/create-brand-branch-command-handler';
import {
  type DeactivateBranchCommand,
  DeactivateBranchCommandHandler,
} from '@/brand/application/branches/deactivate-branch-command-handler';
import {
  type BrandRecoveryKeyDto,
  type GetBrandRecoveryKeyQuery,
  GetBrandRecoveryKeyQueryHandler,
} from '@/brand/application/branches/get-brand-recovery-key-query-handler';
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
  type RelocateBranchCommand,
  RelocateBranchCommandHandler,
} from '@/brand/application/branches/relocate-branch-command-handler';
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
  type RotateBrandRecoveryKeyCommand,
  RotateBrandRecoveryKeyCommandHandler,
  type RotateBrandRecoveryKeyResult,
} from '@/brand/application/branches/rotate-brand-recovery-key-command-handler';
import {
  type UpdateBranchOperationalStatusCommand,
  UpdateBranchOperationalStatusCommandHandler,
  type UpdateBranchOperationalStatusResult,
} from '@/brand/application/branches/update-branch-operational-status-command-handler';
import {
  type UpdateBranchSettingsCommand,
  UpdateBranchSettingsCommandHandler,
} from '@/brand/application/branches/update-branch-settings-command-handler';
import {
  type UpdateBrandSettingsCommand,
  UpdateBrandSettingsCommandHandler,
} from '@/brand/application/branches/update-brand-settings-command-handler';
import { BranchCreatedEventHandler } from '@/brand/application/events/branch-created-event-handler';
import {
  BranchDeactivatedEventHandler,
  BranchRelocatedEventHandler,
} from '@/brand/application/events/branch-lifecycle-projected-event-handlers';
import { BranchSettingsUpdatedEventHandler } from '@/brand/application/events/branch-settings-updated-event-handler';
import { BranchStatusUpdatedEventHandler } from '@/brand/application/events/branch-status-updated-event-handler';
import { BrandSettingsUpdatedEventHandler } from '@/brand/application/events/brand-settings-updated-event-handler';
import { TakeawayWhitelistReviewedEventHandler } from '@/brand/application/events/takeaway-whitelist-reviewed-event-handler';
import {
  BRAND_ONBOARDING_TOKENS,
  type BrandOnboardingProvides,
} from '@/brand/di/slices/brand-onboarding-slice';
import type {
  BranchCreatedPayload,
  BranchDeactivatedPayload,
  BranchRelocatedPayload,
  BranchSettingsUpdatedPayload,
  BranchStatusUpdatedPayload,
  BrandSettingsUpdatedPayload,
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
    RelocateBranch: CommandSpec<
      RelocateBranchCommand,
      Result<{
        readonly branchId: string;
      }>
    >;
    DeactivateBranch: CommandSpec<
      DeactivateBranchCommand,
      Result<{
        readonly branchId: string;
      }>
    >;
    UpdateBranchOperationalStatus: CommandSpec<
      UpdateBranchOperationalStatusCommand,
      Result<UpdateBranchOperationalStatusResult>
    >;
    UpdateBranchSettings: CommandSpec<UpdateBranchSettingsCommand, Result<void>>;
    UpdateBrandSettings: CommandSpec<UpdateBrandSettingsCommand, Result<void>>;
    ReviewTakeawayWhitelist: CommandSpec<ReviewTakeawayWhitelistCommand, Result<void>>;
    RotateBrandRecoveryKey: CommandSpec<
      RotateBrandRecoveryKeyCommand,
      Result<RotateBrandRecoveryKeyResult>
    >;
  }

  interface AppQueryMap {
    GetBrandRecoveryKey: QuerySpec<GetBrandRecoveryKeyQuery, BrandRecoveryKeyDto>;
    ListBrands: QuerySpec<ListBrandsQuery, StorefrontBrandDto[]>;
    ListBrandBranches: QuerySpec<ListBrandBranchesQuery, BrandBranchSummaryDto[]>;
    ResolveBrandByHandle: QuerySpec<ResolveBrandByHandleQuery, BrandStorefrontResponseDto | null>;
    ResolveBranchBySlug: QuerySpec<ResolveBranchBySlugQuery, ResolvedBranchSlugDto | null>;
  }
}

const BRAND_BRANCHES_TOKENS = {
  BRANCH_STATUS_CACHE: 'branchStatusCache',
  BRANCH_CREATED_EVENT_HANDLER: 'branchCreatedEventHandler',
  BRANCH_RELOCATED_EVENT_HANDLER: 'branchRelocatedEventHandler',
  BRANCH_DEACTIVATED_EVENT_HANDLER: 'branchDeactivatedEventHandler',
  BRANCH_STATUS_UPDATED_EVENT_HANDLER: 'branchStatusUpdatedEventHandler',
  BRANCH_SETTINGS_UPDATED_EVENT_HANDLER: 'branchSettingsUpdatedEventHandler',
  TAKEAWAY_WHITELIST_REVIEWED_EVENT_HANDLER: 'takeawayWhitelistReviewedEventHandler',
  LIST_BRANDS_HANDLER: 'listBrandsHandler',
  LIST_BRAND_BRANCHES_HANDLER: 'listBrandBranchesHandler',
  RESOLVE_BRAND_BY_HANDLE_HANDLER: 'resolveBrandByHandleHandler',
  RESOLVE_BRANCH_BY_SLUG_HANDLER: 'resolveBranchBySlugHandler',
  CREATE_BRAND_BRANCH_HANDLER: 'createBrandBranchHandler',
  RELOCATE_BRAND_BRANCH_HANDLER: 'relocateBrandBranchHandler',
  DEACTIVATE_BRAND_BRANCH_HANDLER: 'deactivateBrandBranchHandler',
  UPDATE_BRANCH_STATUS_HANDLER: 'updateBranchStatusHandler',
  UPDATE_BRANCH_SETTINGS_HANDLER: 'updateBranchSettingsHandler',
  UPDATE_BRAND_SETTINGS_HANDLER: 'updateBrandSettingsHandler',
  BRAND_SETTINGS_UPDATED_EVENT_HANDLER: 'brandSettingsUpdatedEventHandler',
  REVIEW_TAKEAWAY_WHITELIST_HANDLER: 'reviewTakeawayWhitelistHandler',
  GET_RECOVERY_KEY_HANDLER: 'getBrandRecoveryKeyHandler',
  ROTATE_RECOVERY_KEY_HANDLER: 'rotateBrandRecoveryKeyHandler',
} as const;

export type BrandBranchesProvides = {
  branchStatusCache: Spec<BranchStatusCache, 'singleton'>;
  branchCreatedEventHandler: Spec<BranchCreatedEventHandler, 'singleton'>;
  branchRelocatedEventHandler: Spec<BranchRelocatedEventHandler, 'singleton'>;
  branchDeactivatedEventHandler: Spec<BranchDeactivatedEventHandler, 'singleton'>;
  branchStatusUpdatedEventHandler: Spec<BranchStatusUpdatedEventHandler, 'singleton'>;
  branchSettingsUpdatedEventHandler: Spec<BranchSettingsUpdatedEventHandler, 'singleton'>;
  takeawayWhitelistReviewedEventHandler: Spec<TakeawayWhitelistReviewedEventHandler, 'singleton'>;
  listBrandsHandler: Spec<ListBrandsQueryHandler, 'singleton'>;
  listBrandBranchesHandler: WithRequirements<
    Spec<ListBrandBranchesQueryHandler, 'scoped'>,
    'request'
  >;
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
  relocateBrandBranchHandler: WithRequirements<
    Spec<RelocateBranchCommandHandler, 'scoped'>,
    'request'
  >;
  deactivateBrandBranchHandler: WithRequirements<
    Spec<DeactivateBranchCommandHandler, 'scoped'>,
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
  updateBrandSettingsHandler: WithRequirements<
    Spec<UpdateBrandSettingsCommandHandler, 'scoped'>,
    'request'
  >;
  brandSettingsUpdatedEventHandler: Spec<BrandSettingsUpdatedEventHandler, 'singleton'>;
  reviewTakeawayWhitelistHandler: WithRequirements<
    Spec<ReviewTakeawayWhitelistCommandHandler, 'scoped'>,
    'request'
  >;
  getBrandRecoveryKeyHandler: WithRequirements<
    Spec<GetBrandRecoveryKeyQueryHandler, 'scoped'>,
    'request'
  >;
  rotateBrandRecoveryKeyHandler: WithRequirements<
    Spec<RotateBrandRecoveryKeyCommandHandler, 'scoped'>,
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
      BRAND_BRANCHES_TOKENS.BRANCH_RELOCATED_EVENT_HANDLER,
      BranchRelocatedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.BRANCH_DEACTIVATED_EVENT_HANDLER,
      BranchDeactivatedEventHandler,
      [
        CORE_TOKENS.UOW,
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
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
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
      BRAND_BRANCHES_TOKENS.RELOCATE_BRAND_BRANCH_HANDLER,
      RelocateBranchCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.DEACTIVATE_BRAND_BRANCH_HANDLER,
      DeactivateBranchCommandHandler,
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
      BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_STATUS_HANDLER,
      UpdateBranchOperationalStatusCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.BRAND_SETTINGS_UPDATED_EVENT_HANDLER,
      BrandSettingsUpdatedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.UPDATE_BRAND_SETTINGS_HANDLER,
      UpdateBrandSettingsCommandHandler,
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
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.GET_RECOVERY_KEY_HANDLER,
      GetBrandRecoveryKeyQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_BRANCHES_TOKENS.ROTATE_RECOVERY_KEY_HANDLER,
      RotateBrandRecoveryKeyCommandHandler,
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
      requiredPermission: 'brand:branch:create',
    },
  );
  commandBus.register(
    'RelocateBranch',
    c.get(BRAND_BRANCHES_TOKENS.RELOCATE_BRAND_BRANCH_HANDLER),
    {
      requiredPermission: 'brand:branch:relocate',
    },
  );
  commandBus.register(
    'DeactivateBranch',
    c.get(BRAND_BRANCHES_TOKENS.DEACTIVATE_BRAND_BRANCH_HANDLER),
    {
      requiredPermission: 'brand:branch:deactivate',
    },
  );
  commandBus.register(
    'UpdateBranchOperationalStatus',
    c.get(BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_STATUS_HANDLER),
    {
      requiredPermission: 'brand:branch:update',
      elevatedPermission: 'platform:support:branch-override',
    },
  );
  commandBus.register(
    'UpdateBranchSettings',
    c.get(BRAND_BRANCHES_TOKENS.UPDATE_BRANCH_SETTINGS_HANDLER),
    {
      requiredPermission: 'brand:branch:update',
    },
  );
  commandBus.register(
    'UpdateBrandSettings',
    c.get(BRAND_BRANCHES_TOKENS.UPDATE_BRAND_SETTINGS_HANDLER),
    {
      requiredPermission: 'catalog:policy:update',
    },
  );
  commandBus.register(
    'ReviewTakeawayWhitelist',
    c.get(BRAND_BRANCHES_TOKENS.REVIEW_TAKEAWAY_WHITELIST_HANDLER),
    {
      requiredPermission: 'brand:pickup-whitelist:review',
    },
  );
  commandBus.register(
    'RotateBrandRecoveryKey',
    c.get(BRAND_BRANCHES_TOKENS.ROTATE_RECOVERY_KEY_HANDLER),
    {
      requiredPermission: 'pos:recovery:rotate-key',
    },
  );
}

export function registerBrandBranchesQueries(
  c: ContextResolver<InferContextResolved<BrandBranchesProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('ListBrands', c.get(BRAND_BRANCHES_TOKENS.LIST_BRANDS_HANDLER));
  queryBus.register('GetBrandRecoveryKey', c.get(BRAND_BRANCHES_TOKENS.GET_RECOVERY_KEY_HANDLER));
  queryBus.register('ListBrandBranches', c.get(BRAND_BRANCHES_TOKENS.LIST_BRAND_BRANCHES_HANDLER), {
    requiredPermission: 'brand:branch:read',
  });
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
  bus.subscribe('BranchRelocated', (event) =>
    scope
      .get(BRAND_BRANCHES_TOKENS.BRANCH_RELOCATED_EVENT_HANDLER)
      .execute(event as DomainEvent<BranchRelocatedPayload>),
  );
  bus.subscribe('BranchDeactivated', (event) =>
    scope
      .get(BRAND_BRANCHES_TOKENS.BRANCH_DEACTIVATED_EVENT_HANDLER)
      .execute(event as DomainEvent<BranchDeactivatedPayload>),
  );
  bus.subscribe('BranchStatusUpdated', (event) =>
    branchStatusUpdated.execute(event as DomainEvent<BranchStatusUpdatedPayload>),
  );
  bus.subscribe('BranchSettingsUpdated', (event) =>
    branchSettingsUpdated.execute(event as DomainEvent<BranchSettingsUpdatedPayload>),
  );
  bus.subscribe('BrandSettingsUpdated', (event) =>
    scope
      .get(BRAND_BRANCHES_TOKENS.BRAND_SETTINGS_UPDATED_EVENT_HANDLER)
      .execute(event as DomainEvent<BrandSettingsUpdatedPayload>),
  );
  bus.subscribe('TakeawayWhitelistReviewed', (event) =>
    whitelistReviewed.execute(event as DomainEvent<TakeawayWhitelistReviewedPayload>),
  );
}
