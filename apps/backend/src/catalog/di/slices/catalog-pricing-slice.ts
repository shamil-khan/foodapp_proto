import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import { BranchCatalogSyncSaga } from '@/catalog/application/events/branch-catalog-sync-saga';
import { BranchMenuOverrideReviewedEventHandler } from '@/catalog/application/events/branch-menu-override-reviewed-event-handler';
import { BranchMenuOverrideUpsertedEventHandler } from '@/catalog/application/events/branch-menu-override-upserted-event-handler';
import {
  BrandCompensationEventHandler,
  type CompensationCatalogPayload,
} from '@/catalog/application/events/brand-compensation-event-handler';
import {
  BrandOnboardingEventHandler,
  type BrandRegisteredCatalogPayload,
} from '@/catalog/application/events/brand-onboarding-event-handler';
import { PricingPolicyUpsertedEventHandler } from '@/catalog/application/events/pricing-policy-upserted-event-handler';
import {
  type GetPricingPolicyQuery,
  GetPricingPolicyQueryHandler,
} from '@/catalog/application/pricing/get-pricing-policy-query-handler';
import {
  type ReviewPriceOverrideCommand,
  ReviewPriceOverrideCommandHandler,
} from '@/catalog/application/pricing/review-price-override-command-handler';
import {
  type UpsertBranchMenuOverrideCommand,
  UpsertBranchMenuOverrideCommandHandler,
  type UpsertBranchMenuOverrideResultDto,
} from '@/catalog/application/pricing/upsert-branch-menu-override-command-handler';
import {
  type UpsertPricingPolicyCommand,
  UpsertPricingPolicyCommandHandler,
} from '@/catalog/application/pricing/upsert-pricing-policy-command-handler';
import {
  CATALOG_DISCOVERY_TOKENS,
  type CatalogDiscoveryProvides,
} from '@/catalog/di/slices/catalog-discovery-slice';
import type {
  BranchCreatedCatalogEvent,
  BranchMenuOverrideReviewedPayload,
  BranchMenuOverrideUpsertedPayload,
  BranchMenuUpdatedEvent,
  BranchSettingsUpdatedCatalogEvent,
  BrandMenuUpdatedEvent,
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
    UpsertBranchMenuOverride: CommandSpec<
      UpsertBranchMenuOverrideCommand,
      Result<UpsertBranchMenuOverrideResultDto>
    >;
    ReviewPriceOverride: CommandSpec<ReviewPriceOverrideCommand, Result<void>>;
  }

  interface AppQueryMap {
    GetPricingPolicy: QuerySpec<GetPricingPolicyQuery, PricingPolicyConfig>;
  }
}

const CATALOG_PRICING_TOKENS = {
  POLICY_UPSERTED_EVENT_HANDLER: 'pricingPolicyUpsertedEventHandler',
  OVERRIDE_UPSERTED_EVENT_HANDLER: 'branchMenuOverrideUpsertedEventHandler',
  OVERRIDE_REVIEWED_EVENT_HANDLER: 'branchMenuOverrideReviewedEventHandler',
  BRAND_ONBOARDING_EVENT_HANDLER: 'catalogBrandOnboardingEventHandler',
  BRAND_COMPENSATION_EVENT_HANDLER: 'catalogBrandCompensationEventHandler',
  BRANCH_SYNC_SAGA: 'branchCatalogSyncSaga',
  GET_PRICING_POLICY_HANDLER: 'getPricingPolicyQueryHandler',
  UPSERT_PRICING_POLICY_HANDLER: 'upsertPricingPolicyCommandHandler',
  UPSERT_BRANCH_MENU_OVERRIDE_HANDLER: 'upsertBranchMenuOverrideCommandHandler',
  REVIEW_PRICE_OVERRIDE_HANDLER: 'reviewPriceOverrideCommandHandler',
} as const;

export type CatalogPricingProvides = {
  pricingPolicyUpsertedEventHandler: Spec<PricingPolicyUpsertedEventHandler, 'singleton'>;
  branchMenuOverrideUpsertedEventHandler: Spec<BranchMenuOverrideUpsertedEventHandler, 'singleton'>;
  branchMenuOverrideReviewedEventHandler: Spec<BranchMenuOverrideReviewedEventHandler, 'singleton'>;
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
  upsertBranchMenuOverrideCommandHandler: WithRequirements<
    Spec<UpsertBranchMenuOverrideCommandHandler, 'scoped'>,
    'request'
  >;
  reviewPriceOverrideCommandHandler: WithRequirements<
    Spec<ReviewPriceOverrideCommandHandler, 'scoped'>,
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
      CATALOG_PRICING_TOKENS.OVERRIDE_UPSERTED_EVENT_HANDLER,
      BranchMenuOverrideUpsertedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_PRICING_TOKENS.OVERRIDE_REVIEWED_EVENT_HANDLER,
      BranchMenuOverrideReviewedEventHandler,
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
      CATALOG_PRICING_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER,
      UpsertBranchMenuOverrideCommandHandler,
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
      requiredPermission: 'pricing:policy:manage',
    },
  );
  commandBus.register(
    'UpsertBranchMenuOverride',
    c.get(CATALOG_PRICING_TOKENS.UPSERT_BRANCH_MENU_OVERRIDE_HANDLER),
  );
  commandBus.register(
    'ReviewPriceOverride',
    c.get(CATALOG_PRICING_TOKENS.REVIEW_PRICE_OVERRIDE_HANDLER),
    {
      requiredPermission: 'catalog:price:approve',
    },
  );
}

// Wires pricing policy query onto QueryBus
export function registerCatalogPricingQueries(
  c: ContextResolver<InferContextResolved<CatalogPricingProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('GetPricingPolicy', c.get(CATALOG_PRICING_TOKENS.GET_PRICING_POLICY_HANDLER));
}

// Subscribes pricing EventHandlers, onboarding EventHandlers, and BranchCatalogSyncSaga onto EventBus
export function registerCatalogPricingSubscribers(
  scope: ContextResolver<InferContextResolved<CatalogPricingProvides>>,
  bus: InMemoryEventBus,
): void {
  const policyUpserted = scope.get(CATALOG_PRICING_TOKENS.POLICY_UPSERTED_EVENT_HANDLER);
  const overrideUpserted = scope.get(CATALOG_PRICING_TOKENS.OVERRIDE_UPSERTED_EVENT_HANDLER);
  const overrideReviewed = scope.get(CATALOG_PRICING_TOKENS.OVERRIDE_REVIEWED_EVENT_HANDLER);
  const onboardingHandler = scope.get(CATALOG_PRICING_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER);
  const compensationHandler = scope.get(CATALOG_PRICING_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER);
  const syncSaga = scope.get(CATALOG_PRICING_TOKENS.BRANCH_SYNC_SAGA);

  bus.subscribe('PricingPolicyUpserted', (event) =>
    policyUpserted.execute(event as DomainEvent<PricingPolicyUpsertedPayload>),
  );
  bus.subscribe('BranchMenuOverrideUpserted', (event) =>
    overrideUpserted.execute(event as DomainEvent<BranchMenuOverrideUpsertedPayload>),
  );
  bus.subscribe('BranchMenuOverrideReviewed', (event) =>
    overrideReviewed.execute(event as DomainEvent<BranchMenuOverrideReviewedPayload>),
  );
  bus.subscribe('BrandProvisioned', (event) =>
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
  bus.subscribe('BranchMenuUpdated', (event) =>
    syncSaga.onBranchMenuUpdated(event as BranchMenuUpdatedEvent),
  );
  bus.subscribe('BrandMenuUpdated', (event) =>
    syncSaga.onBrandMenuUpdated(event as BrandMenuUpdatedEvent),
  );
}
