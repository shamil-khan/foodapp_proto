import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import { BrandBillingCompensationEventHandler } from '@/billing/application/events/brand-billing-compensation-event-handler';
import { BrandOnboardedBillingEventHandler } from '@/billing/application/events/brand-onboarded-billing-event-handler';
import { BrandRiskHoldProjectedEventHandler } from '@/billing/application/events/brand-risk-hold-projected-event-handler';
import { BrandSubscriptionLifecycleProjectedEventHandler } from '@/billing/application/events/brand-subscription-lifecycle-projected-event-handler';
import { RegionalBillingPolicyProjectedEventHandler } from '@/billing/application/events/regional-billing-policy-projected-event-handler';
import { RegionalLegalAgreementPublishedEventHandler } from '@/billing/application/events/regional-legal-agreement-published-event-handler';
import {
  type AdminLegalAgreementItemDto,
  type ListRegionalLegalAgreementsQuery,
  ListRegionalLegalAgreementsQueryHandler,
} from '@/billing/application/legal/list-regional-legal-agreements-query-handler';
import {
  type PublishRegionalLegalAgreementCommand,
  PublishRegionalLegalAgreementCommandHandler,
} from '@/billing/application/legal/publish-regional-legal-agreement-command-handler';
import {
  type ActivateCustomQuoteCommand,
  ActivateCustomQuoteCommandHandler,
} from '@/billing/application/plans/activate-custom-quote-command-handler';
import {
  type GetRegionalOnboardingOptionsQuery,
  GetRegionalOnboardingOptionsQueryHandler,
  type RegionalOnboardingOptionsDto,
} from '@/billing/application/plans/get-regional-onboarding-options-query-handler';
import {
  type IssueMandatoryNoticeCommand,
  IssueMandatoryNoticeCommandHandler,
} from '@/billing/application/plans/issue-mandatory-notice-command-handler';
import {
  type AdminBillingPoliciesDto,
  type ListAdminBillingPoliciesQuery,
  ListAdminBillingPoliciesQueryHandler,
} from '@/billing/application/plans/list-admin-billing-policies-query-handler';
import {
  type UpsertRegionalBillingPlanCommand,
  UpsertRegionalBillingPlanCommandHandler,
} from '@/billing/application/plans/upsert-regional-billing-plan-command-handler';
import {
  type UpsertRegionalDiscountPolicyCommand,
  UpsertRegionalDiscountPolicyCommandHandler,
} from '@/billing/application/plans/upsert-regional-discount-policy-command-handler';
import {
  type BillingComplianceLogSummaryDto,
  type BrandRiskHoldSummaryDto,
  type ListBillingComplianceLogsQuery,
  ListBillingComplianceLogsQueryHandler,
  type ListBrandRiskHoldsQuery,
  ListBrandRiskHoldsQueryHandler,
} from '@/billing/application/risk-holds/list-brand-risk-holds-query-handler';
import {
  type PlaceBrandRiskHoldCommand,
  PlaceBrandRiskHoldCommandHandler,
} from '@/billing/application/risk-holds/place-brand-risk-hold-command-handler';
import {
  type ResolveBrandRiskHoldCommand,
  ResolveBrandRiskHoldCommandHandler,
} from '@/billing/application/risk-holds/resolve-brand-risk-hold-command-handler';
import {
  BILLING_SETTLEMENT_TOKENS,
  type BillingSettlementProvides,
} from '@/billing/di/slices/billing-settlement-slice';
import type {
  BrandOnboardedBillingPayload,
  BrandRiskHoldPlacedPayload,
  BrandRiskHoldStatusUpdatedPayload,
  CustomQuoteActivatedPayload,
  MandatoryNoticeIssuedPayload,
  RegionalBillingPlanUpsertedPayload,
  RegionalDiscountPolicyUpsertedPayload,
  RegionalLegalAgreementPublishedPayload,
} from '@/billing/domain/billing-events';
import { BillingSubscriptionController } from '@/billing/services/billing-subscription-controller';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    UpsertRegionalBillingPlan: CommandSpec<
      UpsertRegionalBillingPlanCommand,
      Result<{
        readonly planId: string;
      }>
    >;
    UpsertRegionalDiscountPolicy: CommandSpec<
      UpsertRegionalDiscountPolicyCommand,
      Result<{
        readonly discountPolicyId: string;
      }>
    >;
    ActivateCustomQuote: CommandSpec<
      ActivateCustomQuoteCommand,
      Result<{
        readonly subscriptionId: string;
      }>
    >;
    IssueMandatoryNotice: CommandSpec<
      IssueMandatoryNoticeCommand,
      Result<{
        readonly noticeEffectiveAt: string;
      }>
    >;
    PublishRegionalLegalAgreement: CommandSpec<
      PublishRegionalLegalAgreementCommand,
      Result<{
        readonly agreementId: string;
        readonly contentSha256: string;
      }>
    >;
    PlaceBrandRiskHold: CommandSpec<
      PlaceBrandRiskHoldCommand,
      Result<{
        readonly holdId: string;
        readonly caseReference: string;
      }>
    >;
    ResolveBrandRiskHold: CommandSpec<
      ResolveBrandRiskHoldCommand,
      Result<{
        readonly holdId: string;
      }>
    >;
  }

  interface AppQueryMap {
    GetRegionalOnboardingOptions: QuerySpec<
      GetRegionalOnboardingOptionsQuery,
      RegionalOnboardingOptionsDto
    >;
    ListAdminBillingPolicies: QuerySpec<ListAdminBillingPoliciesQuery, AdminBillingPoliciesDto>;
    ListRegionalLegalAgreements: QuerySpec<
      ListRegionalLegalAgreementsQuery,
      readonly AdminLegalAgreementItemDto[]
    >;
    ListBrandRiskHolds: QuerySpec<ListBrandRiskHoldsQuery, readonly BrandRiskHoldSummaryDto[]>;
    ListBillingComplianceLogs: QuerySpec<
      ListBillingComplianceLogsQuery,
      readonly BillingComplianceLogSummaryDto[]
    >;
  }
}

export const BILLING_SUBSCRIPTION_TOKENS = {
  BRAND_ONBOARDED_BILLING_EVENT_HANDLER: 'brandOnboardedBillingEventHandler',
  BRAND_BILLING_COMPENSATION_EVENT_HANDLER: 'brandBillingCompensationEventHandler',
  SUBSCRIPTION_LIFECYCLE_PROJECTED_EVENT_HANDLER: 'brandSubscriptionLifecycleProjectedEventHandler',
  REGIONAL_POLICY_PROJECTED_EVENT_HANDLER: 'regionalBillingPolicyProjectedEventHandler',
  LEGAL_AGREEMENT_PUBLISHED_EVENT_HANDLER: 'regionalLegalAgreementPublishedEventHandler',
  RISK_HOLD_PROJECTED_EVENT_HANDLER: 'brandRiskHoldProjectedEventHandler',
  GET_REGIONAL_OPTIONS_HANDLER: 'getRegionalOnboardingOptionsHandler',
  LIST_ADMIN_POLICIES_HANDLER: 'listAdminBillingPoliciesHandler',
  LIST_LEGAL_AGREEMENTS_HANDLER: 'listRegionalLegalAgreementsHandler',
  LIST_RISK_HOLDS_HANDLER: 'listBrandRiskHoldsHandler',
  LIST_COMPLIANCE_LOGS_HANDLER: 'listBillingComplianceLogsHandler',
  UPSERT_PLAN_HANDLER: 'upsertRegionalBillingPlanHandler',
  UPSERT_DISCOUNT_HANDLER: 'upsertRegionalDiscountPolicyHandler',
  ACTIVATE_CUSTOM_QUOTE_HANDLER: 'activateCustomQuoteHandler',
  ISSUE_NOTICE_HANDLER: 'issueMandatoryNoticeHandler',
  PUBLISH_AGREEMENT_HANDLER: 'publishRegionalLegalAgreementHandler',
  PLACE_RISK_HOLD_HANDLER: 'placeBrandRiskHoldHandler',
  RESOLVE_RISK_HOLD_HANDLER: 'resolveBrandRiskHoldHandler',
  CONTROLLER: 'billingSubscriptionController',
} as const;

export type BillingSubscriptionProvides = {
  brandOnboardedBillingEventHandler: Spec<BrandOnboardedBillingEventHandler, 'singleton'>;
  brandBillingCompensationEventHandler: Spec<BrandBillingCompensationEventHandler, 'singleton'>;
  brandSubscriptionLifecycleProjectedEventHandler: Spec<
    BrandSubscriptionLifecycleProjectedEventHandler,
    'singleton'
  >;
  regionalBillingPolicyProjectedEventHandler: Spec<
    RegionalBillingPolicyProjectedEventHandler,
    'singleton'
  >;
  regionalLegalAgreementPublishedEventHandler: Spec<
    RegionalLegalAgreementPublishedEventHandler,
    'singleton'
  >;
  brandRiskHoldProjectedEventHandler: Spec<BrandRiskHoldProjectedEventHandler, 'singleton'>;
  getRegionalOnboardingOptionsHandler: Spec<GetRegionalOnboardingOptionsQueryHandler, 'singleton'>;
  listAdminBillingPoliciesHandler: WithRequirements<
    Spec<ListAdminBillingPoliciesQueryHandler, 'scoped'>,
    'request'
  >;
  listRegionalLegalAgreementsHandler: WithRequirements<
    Spec<ListRegionalLegalAgreementsQueryHandler, 'scoped'>,
    'request'
  >;
  listBrandRiskHoldsHandler: WithRequirements<
    Spec<ListBrandRiskHoldsQueryHandler, 'scoped'>,
    'request'
  >;
  listBillingComplianceLogsHandler: WithRequirements<
    Spec<ListBillingComplianceLogsQueryHandler, 'scoped'>,
    'request'
  >;
  upsertRegionalBillingPlanHandler: WithRequirements<
    Spec<UpsertRegionalBillingPlanCommandHandler, 'scoped'>,
    'request'
  >;
  upsertRegionalDiscountPolicyHandler: WithRequirements<
    Spec<UpsertRegionalDiscountPolicyCommandHandler, 'scoped'>,
    'request'
  >;
  activateCustomQuoteHandler: WithRequirements<
    Spec<ActivateCustomQuoteCommandHandler, 'scoped'>,
    'request'
  >;
  issueMandatoryNoticeHandler: WithRequirements<
    Spec<IssueMandatoryNoticeCommandHandler, 'scoped'>,
    'request'
  >;
  publishRegionalLegalAgreementHandler: WithRequirements<
    Spec<PublishRegionalLegalAgreementCommandHandler, 'scoped'>,
    'request'
  >;
  placeBrandRiskHoldHandler: WithRequirements<
    Spec<PlaceBrandRiskHoldCommandHandler, 'scoped'>,
    'request'
  >;
  resolveBrandRiskHoldHandler: WithRequirements<
    Spec<ResolveBrandRiskHoldCommandHandler, 'scoped'>,
    'request'
  >;
  billingSubscriptionController: Spec<BillingSubscriptionController, 'singleton'>;
};

// Registers regional subscription plans, discounts, custom quotes, legal agreements, and risk holds
export function registerBillingSubscriptionBindings(
  container: Container<CoreWithBusDeps & BillingSettlementProvides>,
): Container<CoreWithBusDeps & BillingSettlementProvides & BillingSubscriptionProvides> {
  return container
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.BRAND_ONBOARDED_BILLING_EVENT_HANDLER,
      BrandOnboardedBillingEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.BRAND_BILLING_COMPENSATION_EVENT_HANDLER,
      BrandBillingCompensationEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.SUBSCRIPTION_LIFECYCLE_PROJECTED_EVENT_HANDLER,
      BrandSubscriptionLifecycleProjectedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.REGIONAL_POLICY_PROJECTED_EVENT_HANDLER,
      RegionalBillingPolicyProjectedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.LEGAL_AGREEMENT_PUBLISHED_EVENT_HANDLER,
      RegionalLegalAgreementPublishedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.RISK_HOLD_PROJECTED_EVENT_HANDLER,
      BrandRiskHoldProjectedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.GET_REGIONAL_OPTIONS_HANDLER,
      GetRegionalOnboardingOptionsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.LIST_ADMIN_POLICIES_HANDLER,
      ListAdminBillingPoliciesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.LIST_LEGAL_AGREEMENTS_HANDLER,
      ListRegionalLegalAgreementsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.LIST_RISK_HOLDS_HANDLER,
      ListBrandRiskHoldsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.LIST_COMPLIANCE_LOGS_HANDLER,
      ListBillingComplianceLogsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.UPSERT_PLAN_HANDLER,
      UpsertRegionalBillingPlanCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.UPSERT_DISCOUNT_HANDLER,
      UpsertRegionalDiscountPolicyCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.ACTIVATE_CUSTOM_QUOTE_HANDLER,
      ActivateCustomQuoteCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.ISSUE_NOTICE_HANDLER,
      IssueMandatoryNoticeCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.PUBLISH_AGREEMENT_HANDLER,
      PublishRegionalLegalAgreementCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.PLACE_RISK_HOLD_HANDLER,
      PlaceBrandRiskHoldCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.RESOLVE_RISK_HOLD_HANDLER,
      ResolveBrandRiskHoldCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BILLING_SETTLEMENT_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BILLING_SUBSCRIPTION_TOKENS.CONTROLLER,
      BillingSubscriptionController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
      ],
      'singleton',
    );
}

export function registerBillingSubscriptionCommands(
  c: ContextResolver<InferContextResolved<BillingSubscriptionProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'UpsertRegionalBillingPlan',
    c.get(BILLING_SUBSCRIPTION_TOKENS.UPSERT_PLAN_HANDLER),
  );
  commandBus.register(
    'UpsertRegionalDiscountPolicy',
    c.get(BILLING_SUBSCRIPTION_TOKENS.UPSERT_DISCOUNT_HANDLER),
  );
  commandBus.register(
    'ActivateCustomQuote',
    c.get(BILLING_SUBSCRIPTION_TOKENS.ACTIVATE_CUSTOM_QUOTE_HANDLER),
    {
      requiredPermission: 'platform:custom-quote:approve',
    },
  );
  commandBus.register(
    'IssueMandatoryNotice',
    c.get(BILLING_SUBSCRIPTION_TOKENS.ISSUE_NOTICE_HANDLER),
    {
      requiredPermission: 'platform:brand:notice-issue',
    },
  );
  commandBus.register(
    'PublishRegionalLegalAgreement',
    c.get(BILLING_SUBSCRIPTION_TOKENS.PUBLISH_AGREEMENT_HANDLER),
    {
      requiredPermission: 'platform:legal-agreement:create',
    },
  );
  commandBus.register(
    'PlaceBrandRiskHold',
    c.get(BILLING_SUBSCRIPTION_TOKENS.PLACE_RISK_HOLD_HANDLER),
    {
      requiredPermission: 'platform:risk-hold:place',
    },
  );
  commandBus.register(
    'ResolveBrandRiskHold',
    c.get(BILLING_SUBSCRIPTION_TOKENS.RESOLVE_RISK_HOLD_HANDLER),
    {
      requiredPermission: 'platform:risk-hold:resolve',
    },
  );
}

export function registerBillingSubscriptionQueries(
  c: ContextResolver<InferContextResolved<BillingSubscriptionProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'GetRegionalOnboardingOptions',
    c.get(BILLING_SUBSCRIPTION_TOKENS.GET_REGIONAL_OPTIONS_HANDLER),
  );
  queryBus.register(
    'ListAdminBillingPolicies',
    c.get(BILLING_SUBSCRIPTION_TOKENS.LIST_ADMIN_POLICIES_HANDLER),
    {
      requiredPermission: 'platform:billing-plan:read',
    },
  );
  queryBus.register(
    'ListRegionalLegalAgreements',
    c.get(BILLING_SUBSCRIPTION_TOKENS.LIST_LEGAL_AGREEMENTS_HANDLER),
    {
      requiredPermission: 'platform:legal-agreement:read',
    },
  );
  queryBus.register(
    'ListBrandRiskHolds',
    c.get(BILLING_SUBSCRIPTION_TOKENS.LIST_RISK_HOLDS_HANDLER),
    {
      requiredPermission: 'platform:risk-hold:read',
    },
  );
  queryBus.register(
    'ListBillingComplianceLogs',
    c.get(BILLING_SUBSCRIPTION_TOKENS.LIST_COMPLIANCE_LOGS_HANDLER),
    {
      requiredPermission: 'platform:compliance-log:read',
    },
  );
}

export function registerBillingSubscriptionSubscribers(
  scope: ContextResolver<InferContextResolved<BillingSubscriptionProvides>>,
  bus: EventBus,
): void {
  const brandOnboarded = scope.get(
    BILLING_SUBSCRIPTION_TOKENS.BRAND_ONBOARDED_BILLING_EVENT_HANDLER,
  );
  const billingCompensation = scope.get(
    BILLING_SUBSCRIPTION_TOKENS.BRAND_BILLING_COMPENSATION_EVENT_HANDLER,
  );
  const lifecycleProjector = scope.get(
    BILLING_SUBSCRIPTION_TOKENS.SUBSCRIPTION_LIFECYCLE_PROJECTED_EVENT_HANDLER,
  );
  const policyProjector = scope.get(
    BILLING_SUBSCRIPTION_TOKENS.REGIONAL_POLICY_PROJECTED_EVENT_HANDLER,
  );
  const agreementProjector = scope.get(
    BILLING_SUBSCRIPTION_TOKENS.LEGAL_AGREEMENT_PUBLISHED_EVENT_HANDLER,
  );
  const riskHoldProjector = scope.get(
    BILLING_SUBSCRIPTION_TOKENS.RISK_HOLD_PROJECTED_EVENT_HANDLER,
  );

  bus.subscribe('BrandOnboarded', (event) =>
    brandOnboarded.execute(event as DomainEvent<BrandOnboardedBillingPayload>),
  );
  bus.subscribe('BrandOnboardingCompensationRequested', (event) =>
    billingCompensation.execute(
      event as DomainEvent<{
        readonly brandId: string;
      }>,
    ),
  );
  bus.subscribe('CustomQuoteActivated', (event) =>
    lifecycleProjector.execute(event as DomainEvent<CustomQuoteActivatedPayload>),
  );
  bus.subscribe('MandatoryNoticeIssued', (event) =>
    lifecycleProjector.execute(event as DomainEvent<MandatoryNoticeIssuedPayload>),
  );
  bus.subscribe('RegionalBillingPlanUpserted', (event) =>
    policyProjector.execute(event as DomainEvent<RegionalBillingPlanUpsertedPayload>),
  );
  bus.subscribe('RegionalDiscountPolicyUpserted', (event) =>
    policyProjector.execute(event as DomainEvent<RegionalDiscountPolicyUpsertedPayload>),
  );
  bus.subscribe('RegionalLegalAgreementPublished', (event) =>
    agreementProjector.execute(event as DomainEvent<RegionalLegalAgreementPublishedPayload>),
  );
  bus.subscribe('BrandRiskHoldPlaced', (event) =>
    riskHoldProjector.execute(event as DomainEvent<BrandRiskHoldPlacedPayload>),
  );
  bus.subscribe('BrandRiskHoldStatusUpdated', (event) =>
    riskHoldProjector.execute(event as DomainEvent<BrandRiskHoldStatusUpdatedPayload>),
  );
}
