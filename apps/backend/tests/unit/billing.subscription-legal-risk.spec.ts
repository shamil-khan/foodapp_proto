import { describe, expect, it } from 'vitest';
import { BrandPaymentCardAggregate } from '@/billing/domain/brand-payment-card-aggregate';
import { BrandRiskHoldAggregate } from '@/billing/domain/brand-risk-hold-aggregate';
import { BrandSubscriptionAggregate } from '@/billing/domain/brand-subscription-aggregate';
import { RegionalLegalAgreementAggregate } from '@/billing/domain/regional-legal-agreement-aggregate';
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
});
