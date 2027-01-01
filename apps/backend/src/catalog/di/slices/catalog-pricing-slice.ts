import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import { BranchCatalogOverrideReviewedEventHandler } from '@/catalog/application/events/branch-catalog-override-reviewed-event-handler';
import { BranchCatalogOverrideUpsertedEventHandler } from '@/catalog/application/events/branch-catalog-override-upserted-event-handler';
import { BranchCatalogSyncSaga } from '@/catalog/application/events/branch-catalog-sync-saga';
import {
  BrandCompensationEventHandler,
  type CompensationCatalogPayload,
} from '@/catalog/application/events/brand-compensation-event-handler';
import { BrandDiscountPresetProjectedEventHandler } from '@/catalog/application/events/brand-discount-preset-projected-event-handler';
import {
  BrandOnboardingEventHandler,
  type BrandRegisteredCatalogPayload,
} from '@/catalog/application/events/brand-onboarding-event-handler';
import { PricingPolicyUpsertedEventHandler } from '@/catalog/application/events/pricing-policy-upserted-event-handler';
import {
  type CreateBrandDiscountPresetCommand,
  CreateBrandDiscountPresetCommandHandler,
} from '@/catalog/application/pricing/create-brand-discount-preset-command-handler';
import {
  type DeleteBrandDiscountPresetCommand,
  DeleteBrandDiscountPresetCommandHandler,
} from '@/catalog/application/pricing/delete-brand-discount-preset-command-handler';
import {
  type GetPricingPolicyQuery,
  GetPricingPolicyQueryHandler,
} from '@/catalog/application/pricing/get-pricing-policy-query-handler';
import {
  type BrandDiscountPresetsResponseDto,
  type ListBrandDiscountPresetsQuery,
  ListBrandDiscountPresetsQueryHandler,
} from '@/catalog/application/pricing/list-brand-discount-presets-query-handler';
import {
  type ReviewPriceOverrideCommand,
  ReviewPriceOverrideCommandHandler,
} from '@/catalog/application/pricing/review-price-override-command-handler';
import {
  type UpdateBrandDiscountPresetCommand,
  UpdateBrandDiscountPresetCommandHandler,
} from '@/catalog/application/pricing/update-brand-discount-preset-command-handler';
import {
  type UpsertBranchCatalogOverrideCommand,
  UpsertBranchCatalogOverrideCommandHandler,
  type UpsertBranchCatalogOverrideResultDto,
} from '@/catalog/application/pricing/upsert-branch-catalog-override-command-handler';
import {
  type UpsertPricingPolicyCommand,
  UpsertPricingPolicyCommandHandler,
} from '@/catalog/application/pricing/upsert-pricing-policy-command-handler';
import {
  CATALOG_DISCOVERY_TOKENS,
  type CatalogDiscoveryProvides,
} from '@/catalog/di/slices/catalog-discovery-slice';
import type {
  BranchCatalogOverrideReviewedPayload,
  BranchCatalogOverrideUpsertedPayload,
  BranchCatalogUpdatedEvent,
  BranchCreatedCatalogEvent,
  BranchSettingsUpdatedCatalogEvent,
  BrandCatalogUpdatedEvent,
  BrandDiscountPresetCreatedPayload,
  BrandDiscountPresetDeletedPayload,
  BrandDiscountPresetUpdatedPayload,
  PricingPolicyUpsertedPayload,
} from '@/catalog/domain/catalog-events';
import type { PricingPolicyConfig } from '@/catalog/domain/pricing-workflow';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

// Type-safe CQRS contract declarations for pricing policies and branch menu price overrides
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    UpsertPricingPolicy: CommandSpec<UpsertPricingPolicyCommand, Result<void>>;
    UpsertBranchCatalogOverride: CommandSpec<
      UpsertBranchCatalogOverrideCommand,
      Result<UpsertBranchCatalogOverrideResultDto>
    >;
    ReviewPriceOverride: CommandSpec<ReviewPriceOverrideCommand, Result<void>>;
    CreateBrandDiscountPreset: CommandSpec<
      CreateBrandDiscountPresetCommand,
      Result<{
        readonly presetId: string;
      }>
    >;
    UpdateBrandDiscountPreset: CommandSpec<UpdateBrandDiscountPresetCommand, Result<void>>;
    DeleteBrandDiscountPreset: CommandSpec<DeleteBrandDiscountPresetCommand, Result<void>>;
  }

  interface AppQueryMap {
    GetPricingPolicy: QuerySpec<GetPricingPolicyQuery, PricingPolicyConfig>;
    ListBrandDiscountPresets: QuerySpec<
      ListBrandDiscountPresetsQuery,
      BrandDiscountPresetsResponseDto
    >;
  }
}

const CATALOG_PRICING_TOKENS = {
  POLICY_UPSERTED_EVENT_HANDLER: 'pricingPolicyUpsertedEventHandler',
  BRANCH_CATALOG_OVERRIDE_UPSERTED_EVENT_HANDLER: 'branchCatalogOverrideUpsertedEventHandler',
  BRANCH_CATALOG_OVERRIDE_REVIEWED_EVENT_HANDLER: 'branchCatalogOverrideReviewedEventHandler',
  BRAND_ONBOARDING_EVENT_HANDLER: 'catalogBrandOnboardingEventHandler',
  BRAND_COMPENSATION_EVENT_HANDLER: 'catalogBrandCompensationEventHandler',
  BRANCH_SYNC_SAGA: 'branchCatalogSyncSaga',
  GET_PRICING_POLICY_HANDLER: 'getPricingPolicyQueryHandler',
  UPSERT_PRICING_POLICY_HANDLER: 'upsertPricingPolicyCommandHandler',
  UPSERT_BRANCH_CATALOG_OVERRIDE_HANDLER: 'upsertBranchCatalogOverrideCommandHandler',
  REVIEW_PRICE_OVERRIDE_HANDLER: 'reviewPriceOverrideCommandHandler',
  DISCOUNT_PRESET_PROJECTED_EVENT_HANDLER: 'brandDiscountPresetProjectedEventHandler',
  LIST_DISCOUNT_PRESETS_HANDLER: 'listBrandDiscountPresetsQueryHandler',
  CREATE_DISCOUNT_PRESET_HANDLER: 'createBrandDiscountPresetCommandHandler',
  UPDATE_DISCOUNT_PRESET_HANDLER: 'updateBrandDiscountPresetCommandHandler',
  DELETE_DISCOUNT_PRESET_HANDLER: 'deleteBrandDiscountPresetCommandHandler',
} as const;

export type CatalogPricingProvides = {
  pricingPolicyUpsertedEventHandler: Spec<PricingPolicyUpsertedEventHandler, 'singleton'>;
  branchCatalogOverrideUpsertedEventHandler: Spec<
    BranchCatalogOverrideUpsertedEventHandler,
    'singleton'
  >;
  branchCatalogOverrideReviewedEventHandler: Spec<
    BranchCatalogOverrideReviewedEventHandler,
    'singleton'
  >;
  catalogBrandOnboardingEventHandler: Spec<BrandOnboardingEventHandler, 'singleton'>;
  catalogBrandCompensationEventHandler: Spec<BrandCompensationEventHandler, 'singleton'>;
  branchCatalogSyncSaga: Spec<BranchCatalogSyncSaga, 'singleton'>;
  getPricingPolicyQueryHandler: WithRequirements<
    Spec<GetPricingPolicyQueryHandler, 'scoped'>,
    'request'
  >;
  upsertPricingPolicyCommandHandler: WithRequirements<
    Spec<UpsertPricingPolicyCommandHandler, 'scoped'>,
    'request'
  >;
  upsertBranchCatalogOverrideCommandHandler: WithRequirements<
    Spec<UpsertBranchCatalogOverrideCommandHandler, 'scoped'>,
    'request'
  >;
  reviewPriceOverrideCommandHandler: WithRequirements<
    Spec<ReviewPriceOverrideCommandHandler, 'scoped'>,
    'request'
  >;
  brandDiscountPresetProjectedEventHandler: Spec<
    BrandDiscountPresetProjectedEventHandler,
    'singleton'
  >;
  listBrandDiscountPresetsQueryHandler: WithRequirements<
    Spec<ListBrandDiscountPresetsQueryHandler, 'scoped'>,
    'request'
  >;
  createBrandDiscountPresetCommandHandler: WithRequirements<
    Spec<CreateBrandDiscountPresetCommandHandler, 'scoped'>,
    'request'
  >;
  updateBrandDiscountPresetCommandHandler: WithRequirements<
    Spec<UpdateBrandDiscountPresetCommandHandler, 'scoped'>,
    'request'
  >;
  deleteBrandDiscountPresetCommandHandler: WithRequirements<
    Spec<DeleteBrandDiscountPresetCommandHandler, 'scoped'>,
    'request'
  >;
};

// Registers pricing policy & override EventHandlers, onboarding handlers, sync saga, and CQRS handlers
export function registerCatalogPricingBindings(
  container: Container<CoreWithBusDeps & CatalogDiscoveryProvides>,
): Container<CoreWithBusDeps & CatalogDiscoveryProvides & CatalogPricingProvides> {
  return container
    .registerClass(
      CATALOG_PRICING_TOKENS.POLICY_UPSERTED_EVENT_HANDLER,
      PricingPolicyUpsertedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.BRANCH_CATALOG_OVERRIDE_UPSERTED_EVENT_HANDLER,
      BranchCatalogOverrideUpsertedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.BRANCH_CATALOG_OVERRIDE_REVIEWED_EVENT_HANDLER,
      BranchCatalogOverrideReviewedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER,
      BrandOnboardingEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER,
      BrandCompensationEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.BRANCH_SYNC_SAGA,
      BranchCatalogSyncSaga,
      [
        CORE_TOKENS.UOW,
        CATALOG_DISCOVERY_TOKENS.SNAPSHOT_REPO,
        CORE_TOKENS.REDIS,
        CORE_TOKENS.SAGA_REPO,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.GET_PRICING_POLICY_HANDLER,
      GetPricingPolicyQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.UPSERT_PRICING_POLICY_HANDLER,
      UpsertPricingPolicyCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.UPSERT_BRANCH_CATALOG_OVERRIDE_HANDLER,
      UpsertBranchCatalogOverrideCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.DISCOUNT_PRESET_PROJECTED_EVENT_HANDLER,
      BrandDiscountPresetProjectedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.LIST_DISCOUNT_PRESETS_HANDLER,
      ListBrandDiscountPresetsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.CREATE_DISCOUNT_PRESET_HANDLER,
      CreateBrandDiscountPresetCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.UPDATE_DISCOUNT_PRESET_HANDLER,
      UpdateBrandDiscountPresetCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.DELETE_DISCOUNT_PRESET_HANDLER,
      DeleteBrandDiscountPresetCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER,
      ReviewPriceOverrideCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires pricing policy and branch menu override commands onto CommandBus
export function registerCatalogPricingCommands(
  c: ContextResolver<InferContextResolved<CatalogPricingProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'UpsertPricingPolicy',
    c.get(CATALOG_PRICING_TOKENS.UPSERT_PRICING_POLICY_HANDLER),
    {
      requiredPermission: 'catalog:policy:update',
    },
  );
  commandBus.register(
    'UpsertBranchCatalogOverride',
    c.get(CATALOG_PRICING_TOKENS.UPSERT_BRANCH_CATALOG_OVERRIDE_HANDLER),
  );
  commandBus.register(
    'ReviewPriceOverride',
    c.get(CATALOG_PRICING_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER),
    {
      requiredPermission: 'catalog:price:review',
    },
  );
  commandBus.register(
    'CreateBrandDiscountPreset',
    c.get(CATALOG_PRICING_TOKENS.CREATE_DISCOUNT_PRESET_HANDLER),
    {
      requiredPermission: 'catalog:policy:update',
    },
  );
  commandBus.register(
    'UpdateBrandDiscountPreset',
    c.get(CATALOG_PRICING_TOKENS.UPDATE_DISCOUNT_PRESET_HANDLER),
    {
      requiredPermission: 'catalog:policy:update',
    },
  );
  commandBus.register(
    'DeleteBrandDiscountPreset',
    c.get(CATALOG_PRICING_TOKENS.DELETE_DISCOUNT_PRESET_HANDLER),
    {
      requiredPermission: 'catalog:policy:update',
    },
  );
}

// Wires pricing policy query onto QueryBus
export function registerCatalogPricingQueries(
  c: ContextResolver<InferContextResolved<CatalogPricingProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('GetPricingPolicy', c.get(CATALOG_PRICING_TOKENS.GET_PRICING_POLICY_HANDLER), {
    requiredPermission: 'catalog:item:read',
    elevatedPermission: 'platform:support:catalog-override',
  });
  queryBus.register(
    'ListBrandDiscountPresets',
    c.get(CATALOG_PRICING_TOKENS.LIST_DISCOUNT_PRESETS_HANDLER),
    {
      requiredPermission: 'catalog:item:read',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
}

// Subscribes pricing EventHandlers, onboarding EventHandlers, and BranchCatalogSyncSaga onto EventBus
export function registerCatalogPricingSubscribers(
  scope: ContextResolver<InferContextResolved<CatalogPricingProvides>>,
  bus: InMemoryEventBus,
): void {
  const policyUpserted = scope.get(CATALOG_PRICING_TOKENS.POLICY_UPSERTED_EVENT_HANDLER);
  const overrideUpserted = scope.get(
    CATALOG_PRICING_TOKENS.BRANCH_CATALOG_OVERRIDE_UPSERTED_EVENT_HANDLER,
  );
  const overrideReviewed = scope.get(
    CATALOG_PRICING_TOKENS.BRANCH_CATALOG_OVERRIDE_REVIEWED_EVENT_HANDLER,
  );
  const onboardingHandler = scope.get(CATALOG_PRICING_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER);
  const compensationHandler = scope.get(CATALOG_PRICING_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER);
  const syncSaga = scope.get(CATALOG_PRICING_TOKENS.BRANCH_SYNC_SAGA);

  const presetProjector = scope.get(CATALOG_PRICING_TOKENS.DISCOUNT_PRESET_PROJECTED_EVENT_HANDLER);
  bus.subscribe('PricingPolicyUpserted', (event) =>
    policyUpserted.execute(event as DomainEvent<PricingPolicyUpsertedPayload>),
  );
  bus.subscribe('BrandDiscountPresetCreated', (event) =>
    presetProjector.execute(event as DomainEvent<BrandDiscountPresetCreatedPayload>),
  );
  bus.subscribe('BrandDiscountPresetUpdated', (event) =>
    presetProjector.execute(event as DomainEvent<BrandDiscountPresetUpdatedPayload>),
  );
  bus.subscribe('BrandDiscountPresetDeleted', (event) =>
    presetProjector.execute(event as DomainEvent<BrandDiscountPresetDeletedPayload>),
  );
  bus.subscribe('BranchCatalogOverrideUpserted', (event) =>
    overrideUpserted.execute(event as DomainEvent<BranchCatalogOverrideUpsertedPayload>),
  );
  bus.subscribe('BranchCatalogOverrideReviewed', (event) =>
    overrideReviewed.execute(event as DomainEvent<BranchCatalogOverrideReviewedPayload>),
  );
  bus.subscribe('BrandOnboarded', (event) =>
    onboardingHandler.execute(event as DomainEvent<BrandRegisteredCatalogPayload>),
  );
  bus.subscribe('BrandOnboardingCompensationRequested', (event) =>
    compensationHandler.execute(event as DomainEvent<CompensationCatalogPayload>),
  );
  bus.subscribe('BranchProvisioned', (event) =>
    syncSaga.onBranchProvisioned(event as BranchCreatedCatalogEvent),
  );
  bus.subscribe('BranchSettingsUpdated', (event) =>
    syncSaga.onBranchSettingsUpdated(event as BranchSettingsUpdatedCatalogEvent),
  );
  bus.subscribe('BranchCatalogUpdated', (event) =>
    syncSaga.onBranchMenuUpdated(event as BranchCatalogUpdatedEvent),
  );
  bus.subscribe('BrandCatalogUpdated', (event) =>
    syncSaga.onBrandMenuUpdated(event as BrandCatalogUpdatedEvent),
  );
}
