import { describe, expect, it } from 'vitest';
import { ListRegionalLegalAgreementsQueryHandler } from '@/billing/application/legal/list-regional-legal-agreements-query-handler';
import { ListAdminBillingPoliciesQueryHandler } from '@/billing/application/plans/list-admin-billing-policies-query-handler';
import {
  ListBillingComplianceLogsQueryHandler,
  ListBrandRiskHoldsQueryHandler,
} from '@/billing/application/risk-holds/list-brand-risk-holds-query-handler';
import { BrandPaymentCardAggregate } from '@/billing/domain/brand-payment-card-aggregate';
import { BrandRiskHoldAggregate } from '@/billing/domain/brand-risk-hold-aggregate';
import { BrandSubscriptionAggregate } from '@/billing/domain/brand-subscription-aggregate';
import { RegionalBillingPolicyAggregate } from '@/billing/domain/regional-billing-policy-aggregate';
import { RegionalLegalAgreementAggregate } from '@/billing/domain/regional-legal-agreement-aggregate';
import { DomainError, err, ok } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { ListPlatformStaffQueryHandler } from '@/iam/application/platform-roles/list-platform-staff-query-handler';
import { PlatformRoleAggregate } from '@/iam/domain/platform-role-aggregate';
import { SEED_IDS } from '../helpers/test-fixtures';

const meta = {
  requestId: 'req-sub-1',
  actorId: SEED_IDS.PLATFORM_ADMIN,
  brandId: SEED_IDS.PIZZA_HUT_BRAND,
};

describe('billing.subscription-legal-risk — ADR-026 Subscription, Legal, Risk Hold & Platform Role Aggregates', () => {
  it('enforces Best-Discount-Wins (promo vs cycle), term commitment lock, and custom quote activation', () => {
    const fixedNow = new Date('2026-06-01T00:00:00.000Z');
    const lockedRes = BrandSubscriptionAggregate.lockInitialSubscription(
      'sub-uk-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        planId: SEED_IDS.GB_MULTI_STANDARD_PLAN,
        planCode: 'GB_MULTI_STANDARD',
        pricingModel: 'HYBRID',
        countryCode: 'GB',
        currencyCode: 'GBP',
        brandType: 'MULTI_BRANCH',
        billingCycle: 'YEARLY',
        monthlyBaseFee: '129.00',
        commissionRatePercent: '6.50',
        freeTurnoverShieldAmount: '5000.00',
        halfYearlyDiscountPercent: '10.00',
        yearlyDiscountPercent: '20.00',
        launchPromoPercent: '50.00',
        launchPromoMonths: 6,
        addonModuleKeys: [
          'LOYALTY_PROGRAM',
        ],
        now: fixedNow,
      },
      meta,
    );

    expect(lockedRes.ok).toBe(true);
    if (!lockedRes.ok) return;
    const sub = lockedRes.value;
    expect(sub.snapshot.lockedDiscountPercent).toBe('50.00');
    expect(sub.snapshot.subscriptionStatus).toBe('ACTIVE');

    // Fee-change notice blocked while 12-month commitment lock is active
    const earlyNotice = sub.issueMandatoryNotice(
      {
        noticeType: 'FEE_CHANGE',
        statutoryNoticeDays: 30,
        reason: 'Annual rate review',
        now: new Date('2026-09-01T00:00:00.000Z'),
      },
      meta,
    );
    expect(earlyNotice.ok).toBe(false);
    if (!earlyNotice.ok) {
      expect(earlyNotice.error.code).toBe('TERM_LOCK_ACTIVE');
      expect(earlyNotice.error.statusCode).toBe(409);
    }

    // Fee-change notice succeeds after commitmentEndsAt
    const postLockNotice = sub.issueMandatoryNotice(
      {
        noticeType: 'FEE_CHANGE',
        statutoryNoticeDays: 30,
        reason: 'Post-commitment renewal schedule update',
        now: new Date('2027-07-01T00:00:00.000Z'),
      },
      meta,
    );
    expect(postLockNotice.ok).toBe(true);
    expect(sub.snapshot.subscriptionStatus).toBe('NOTICE_PERIOD');

    // Custom quote activation workflow
    const customRes = BrandSubscriptionAggregate.lockInitialSubscription(
      'sub-custom-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        planId: SEED_IDS.GB_MULTI_CUSTOM_QUOTE_PLAN,
        planCode: 'GB_MULTI_CUSTOM_QUOTE',
        pricingModel: 'CUSTOM_QUOTE',
        countryCode: 'GB',
        currencyCode: 'GBP',
        brandType: 'MULTI_BRANCH',
        billingCycle: 'YEARLY',
        monthlyBaseFee: '0.00',
        commissionRatePercent: '0.00',
        freeTurnoverShieldAmount: '0.00',
        halfYearlyDiscountPercent: '10.00',
        yearlyDiscountPercent: '20.00',
        launchPromoPercent: '50.00',
        launchPromoMonths: 6,
        addonModuleKeys: [],
        now: fixedNow,
      },
      meta,
    );
    expect(customRes.ok).toBe(true);
    if (!customRes.ok) return;
    expect(customRes.value.snapshot.subscriptionStatus).toBe('PENDING_CUSTOM_QUOTE');

    const activated = customRes.value.activateCustomQuote(
      {
        monthlyBaseFee: '299.00',
        commissionRatePercent: '4.50',
        freeTurnoverShieldAmount: '15000.00',
        commitmentMonths: 24,
        auditReason: 'Enterprise 25-site signed MSA schedule',
        now: fixedNow,
      },
      meta,
    );
    expect(activated.ok).toBe(true);
    expect(customRes.value.snapshot.subscriptionStatus).toBe('ACTIVE');
    expect(customRes.value.snapshot.lockedMonthlyBaseFee).toBe('299.00');
  });

  it('publishes RegionalLegalAgreementAggregate with deterministic SHA-256 content hash', () => {
    const res = RegionalLegalAgreementAggregate.publish(
      'agr-uk-v2',
      {
        countryCode: 'GB',
        agreementType: 'MERCHANT_SERVICE_AGREEMENT',
        version: '2026.2',
        locale: 'en-GB',
        title: 'UK Merchant Service Agreement v2026.2',
        contentMarkdown: '## Updated UK Merchant Service Terms\n1. Statutory notice is 30 days.',
        governingLawJurisdiction: 'England and Wales',
        disputeResolutionVenue: 'LCIA London',
        feeChangeNoticeDays: 30,
        deactivationNoticeDays: 14,
        payoutHoldMaxDays: 15,
        publishedByUserId: SEED_IDS.PLATFORM_ADMIN,
      },
      meta,
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.snapshot.contentSha256).toHaveLength(64);
    expect(res.value.snapshot.version).toBe('2026.2');
  });

  it('manages BrandRiskHoldAggregate placement, resolution, and closed-case immutability', () => {
    const holdRes = BrandRiskHoldAggregate.placeHold(
      'hold-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        caseCategory: 'PLATFORM_LOOPHOLE_ABUSE',
        severity: 'HIGH',
        holdScope: 'PAYOUTS_ONLY',
        title: 'Duplicate free-shield address check',
        merchantVisibleReason: 'Payouts temporarily paused pending address verification.',
        heldAmountAtStart: '450.00',
        currencyCode: 'GBP',
        payoutHoldMaxDays: 15,
        placedByUserId: SEED_IDS.PLATFORM_ADMIN,
      },
      meta,
    );

    expect(holdRes.ok).toBe(true);
    if (!holdRes.ok) return;
    const hold = holdRes.value;
    expect(hold.snapshot.status).toBe('ACTIVE_HOLD');
    expect(hold.snapshot.caseReference).toMatch(/^HOLD-/);

    const cleared = hold.resolveHold(
      {
        nextStatus: 'RESOLVED_CLEARED',
        resolutionOutcome: 'Verified independent commercial lease',
        resolvedByUserId: SEED_IDS.PLATFORM_ADMIN,
      },
      meta,
    );
    expect(cleared.ok).toBe(true);
    expect(hold.snapshot.status).toBe('RESOLVED_CLEARED');

    const secondResolve = hold.resolveHold(
      {
        nextStatus: 'ESCALATED_DEACTIVATED',
        resolutionOutcome: 'Duplicate close attempt',
        resolvedByUserId: SEED_IDS.PLATFORM_ADMIN,
      },
      meta,
    );
    expect(secondResolve.ok).toBe(false);
    if (!secondResolve.ok) expect(secondResolve.error.code).toBe('RISK_HOLD_CLOSED');
  });

  it('manages BrandPaymentCardAggregate and PlatformRoleAggregate lifecycle invariants', () => {
    const cardRes = BrandPaymentCardAggregate.addCard(
      'card-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        gatewayCode: 'STRIPE',
        paymentMethodToken: 'pm_tok_visa_4242',
        cardBrand: 'VISA',
        last4: '4242',
        expiryMonth: 11,
        expiryYear: 2029,
        holderName: 'Tom Owner',
        billingPostcode: 'BS8 1AA',
        billingCountryCode: 'GB',
        isPrimary: true,
      },
      meta,
    );
    expect(cardRes.ok).toBe(true);
    if (cardRes.ok) {
      expect(cardRes.value.snapshot.last4).toBe('4242');
      expect(cardRes.value.removeCard(meta).ok).toBe(true);
      expect(cardRes.value.snapshot.isDeleted).toBe(true);
    }

    const reservedRole = PlatformRoleAggregate.createCustom(
      'role-res-1',
      {
        name: 'PLATFORM_SUPER_ADMIN',
        permissions: [
          'platform:brand:read',
        ],
      },
      meta,
    );
    expect(reservedRole.ok).toBe(false);

    const customRole = PlatformRoleAggregate.createCustom(
      'role-fin-2',
      {
        name: 'REGIONAL_AUDITOR',
        description: 'Read-only compliance auditor',
        permissions: [
          'platform:brand:read',
          'platform:compliance-log:read',
        ],
      },
      meta,
    );
    expect(customRole.ok).toBe(true);
    if (customRole.ok) {
      expect(customRole.value.softDelete(true, meta).ok).toBe(false);
      expect(customRole.value.softDelete(false, meta).ok).toBe(true);
    }
  });

  it('replays RegionalBillingPolicyAggregate plan & discount upserts and validates inputs', () => {
    const policy = RegionalBillingPolicyAggregate.empty('plan-uk-1');
    const badPlan = policy.recordPlanUpsert(
      {
        isNew: true,
        countryCode: 'GB',
        currencyCode: 'GBP',
        brandType: 'SINGLE_BRANCH',
        planCode: 'X',
        name: 'A',
        pricingModel: 'HYBRID',
        monthlyBaseFee: '49.00',
        commissionRatePercent: '7.50',
        freeTurnoverShieldAmount: '1500.00',
        includedModuleKeys: [
          'ORDERS_ONLINE',
        ],
      },
      meta,
    );
    expect(badPlan.ok).toBe(false);

    const goodPlan = policy.recordPlanUpsert(
      {
        isNew: false,
        countryCode: 'gb',
        currencyCode: 'gbp',
        brandType: 'SINGLE_BRANCH',
        planCode: 'gb_single_pro',
        name: 'UK Single Pro',
        pricingModel: 'HYBRID',
        monthlyBaseFee: '49.00',
        commissionRatePercent: '7.50',
        freeTurnoverShieldAmount: '1500.00',
        includedModuleKeys: [
          'orders_online',
          'catalog',
        ],
      },
      meta,
    );
    expect(goodPlan.ok).toBe(true);
    expect(policy.snapshot.name).toBe('UK Single Pro');

    const discAgg = RegionalBillingPolicyAggregate.empty('disc-uk-1');
    expect(
      discAgg.recordDiscountUpsert(
        {
          isNew: true,
          countryCode: 'GB',
          currencyCode: 'GBP',
          name: 'A',
          halfYearlyDiscountPercent: '10.00',
          yearlyDiscountPercent: '20.00',
          launchPromoPercent: '50.00',
          launchPromoMonths: 6,
        },
        meta,
      ).ok,
    ).toBe(false);
    expect(
      discAgg.recordDiscountUpsert(
        {
          isNew: false,
          countryCode: 'GB',
          currencyCode: 'GBP',
          name: 'UK Standard Promo',
          halfYearlyDiscountPercent: '10.00',
          yearlyDiscountPercent: '20.00',
          launchPromoPercent: '50.00',
          launchPromoMonths: 6,
        },
        meta,
      ).ok,
    ).toBe(true);
    expect(discAgg.snapshot.name).toBe('UK Standard Promo');
  });

  it('enforces permissions and maps rows in admin billing, legal, risk-hold, compliance & platform-staff query handlers', async () => {
    const allowAuthz = {
      assertPermission: () => ok(undefined),
    } as never;
    const denyAuthz = {
      assertPermission: () => err(new DomainError('FORBIDDEN', 'Denied', 403)),
    } as never;

    let callIdx = 0;
    const mockReadRepo = {
      findMany: async () => {
        callIdx += 1;
        if (callIdx === 1) {
          return [
            {
              id: 'p1',
              countryCode: 'GB',
              currencyCode: 'GBP',
              brandType: 'SINGLE_BRANCH',
              planCode: 'GB_STD',
              name: 'Standard',
              description: null,
              pricingModel: 'HYBRID',
              monthlyBaseFee: '49.00',
              commissionRatePercent: '7.50',
              freeTurnoverShieldAmount: '1500.00',
              includedModuleKeys: 'ORDERS_ONLINE, CATALOG',
              isActive: true,
              sortOrder: 1,
            },
          ];
        }
        if (callIdx === 2) {
          return [
            {
              id: 'a1',
              countryCode: 'GB',
              currencyCode: 'GBP',
              moduleKey: 'LOYALTY',
              name: 'Loyalty',
              description: null,
              monthlyFee: '19.00',
              perOrderFee: '0.05',
              isActive: true,
            },
          ];
        }
        if (callIdx === 3) {
          return [
            {
              id: 'd1',
              countryCode: 'GB',
              currencyCode: 'GBP',
              name: 'UK Promo',
              halfYearlyDiscountPercent: '10.00',
              yearlyDiscountPercent: '20.00',
              launchPromoPercent: '50.00',
              launchPromoMonths: 6,
              referralBonusPercent: '5.00',
              isActive: true,
            },
          ];
        }
        return [
          {
            id: 'g1',
            countryCode: 'GB',
            currencyCode: 'GBP',
            gatewayCode: 'STRIPE',
            displayName: 'Stripe UK',
            supportedMethods: 'CARD, DIRECT_DEBIT',
            supportsAutoDebit: true,
            supportsPayouts: true,
            isDefaultForRegion: true,
            isActive: true,
          },
        ];
      },
    } as unknown as ReadRepository;

    await expect(
      new ListAdminBillingPoliciesQueryHandler(mockReadRepo, denyAuthz).execute({}),
    ).rejects.toThrow();
    const policies = await new ListAdminBillingPoliciesQueryHandler(
      mockReadRepo,
      allowAuthz,
    ).execute({
      countryCode: 'gb',
    });
    expect(policies.plans[0]?.includedModuleKeys).toEqual([
      'ORDERS_ONLINE',
      'CATALOG',
    ]);
    expect(policies.gateways[0]?.supportedMethods).toEqual([
      'CARD',
      'DIRECT_DEBIT',
    ]);

    const legalRepo = {
      findMany: async () => [
        {
          id: 'agr-1',
          countryCode: 'GB',
          agreementType: 'MERCHANT_SERVICE_AGREEMENT',
          version: '2026.1',
          locale: 'en-GB',
          title: 'UK MSA',
          summaryOfChanges: null,
          contentMarkdown: '# Terms',
          contentSha256: 'abc',
          governingLawJurisdiction: 'England',
          disputeResolutionVenue: 'LCIA',
          feeChangeNoticeDays: 30,
          deactivationNoticeDays: 14,
          payoutHoldMaxDays: 15,
          requiresExplicitScrollToBottom: true,
          effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
          isActive: true,
        },
      ],
    } as unknown as ReadRepository;
    await expect(
      new ListRegionalLegalAgreementsQueryHandler(legalRepo, denyAuthz).execute({}),
    ).rejects.toThrow();
    const agreements = await new ListRegionalLegalAgreementsQueryHandler(
      legalRepo,
      allowAuthz,
    ).execute({
      countryCode: 'GB',
    });
    expect(agreements[0]?.version).toBe('2026.1');

    const riskRepo = {
      findMany: async () => [
        {
          id: 'h1',
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          caseReference: 'HOLD-1',
          caseCategory: 'COMPLIANCE_KYC_TAX',
          severity: 'LOW',
          holdScope: 'PAYOUTS_ONLY',
          status: 'ACTIVE_HOLD',
          title: 'Check',
          merchantVisibleReason: 'Pending check',
          internalInvestigationNotes: null,
          heldAmountAtStart: '0.00',
          currencyCode: 'GBP',
          holdStartedAt: new Date('2026-01-01T00:00:00.000Z'),
          holdExpiresAt: new Date('2026-01-16T00:00:00.000Z'),
          resolvedAt: null,
          resolutionOutcome: null,
          subscriptionId: null,
          riskHoldId: null,
          eventType: 'RISK_HOLD_PLACED',
          agreementVersion: null,
          noticeDaysApplied: null,
          noticeEffectiveAt: null,
          actorId: SEED_IDS.PLATFORM_ADMIN,
          actorSource: 'PLATFORM_STAFF',
          reason: 'Audit',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    } as unknown as ReadRepository;
    await expect(
      new ListBrandRiskHoldsQueryHandler(riskRepo, denyAuthz).execute({}),
    ).rejects.toThrow();
    const holds = await new ListBrandRiskHoldsQueryHandler(riskRepo, allowAuthz).execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
    });
    expect(holds[0]?.caseReference).toBe('HOLD-1');

    await expect(
      new ListBillingComplianceLogsQueryHandler(riskRepo, denyAuthz).execute({}),
    ).rejects.toThrow();
    const logs = await new ListBillingComplianceLogsQueryHandler(riskRepo, allowAuthz).execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
    });
    expect(logs[0]?.eventType).toBe('RISK_HOLD_PLACED');

    const staffRepo = {
      findMany: async () => [
        {
          id: SEED_IDS.PLATFORM_ADMIN,
          email: 'john@example.com',
          name: 'John Admin',
          platformStaffRoleId: SEED_IDS.PLATFORM_SUPER_ADMIN_ROLE,
          banned: false,
        },
      ],
    } as unknown as ReadRepository;
    await expect(
      new ListPlatformStaffQueryHandler(staffRepo, denyAuthz).execute(),
    ).rejects.toThrow();
    const staff = await new ListPlatformStaffQueryHandler(staffRepo, allowAuthz).execute();
    expect(staff[0]?.email).toBe('john@example.com');
  });
});
