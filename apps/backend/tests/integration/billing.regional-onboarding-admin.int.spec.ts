import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPlatformAdmin, loginPosStaff, registerBrandWithOtp } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('billing.regional-onboarding-admin — ADR-026 Onboarding, Module Gating, Cards, Risk Holds & Platform RBAC', () => {
  let adminToken = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    adminToken = await loginPlatformAdmin(client);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('serves regional onboarding options for GB, PK, and US with plans, gateways, and active legal agreements', async () => {
    for (const [countryCode, expectedCurrency] of [
      [
        'GB',
        'GBP',
      ],
      [
        'PK',
        'PKR',
      ],
      [
        'US',
        'USD',
      ],
    ] as const) {
      const res = await client.get<{
        countryCode: string;
        currencyCode: string;
        plans: unknown[];
        gateways: unknown[];
        legalAgreement: {
          version: string;
        } | null;
      }>(`/api/billing/onboarding-options?countryCode=${countryCode}`);
      expect(res.status).toBe(200);
      expect(res.body.currencyCode).toBe(expectedCurrency);
      expect(res.body.plans.length).toBeGreaterThan(0);
      expect(res.body.gateways.length).toBeGreaterThan(0);
      expect(res.body.legalAgreement?.version).toBe('2026.1');
    }
  });

  it('enforces 3-strike OTP lockout (403 OTP_MAX_ATTEMPTS_EXCEEDED) during brand registration', async () => {
    const suffix = randomUUID().slice(0, 8);
    const handle = `otp-lock-${suffix}`;
    const ownerEmail = `lock-${suffix}@example.com`;

    const otpRes = await client.post<{
      otpRequestId: string;
    }>('/api/brands/register/request-otp', {
      handle,
      ownerName: 'OTP Lock Owner',
      ownerEmail,
      countryCode: 'GB',
      planId: SEED_IDS.GB_HOME_STARTER_PLAN,
      selectedGatewayCode: 'STRIPE',
      termsAcceptedVersion: '2026.1',
    });
    expect(otpRes.status).toBe(200);

    const baseRegPayload = {
      otpRequestId: otpRes.body.otpRequestId,
      otpCode: '000000',
      brandName: `OTP Lock Kitchen ${suffix}`,
      handle,
      brandType: 'HOME_KITCHEN',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_HOME_STARTER_PLAN,
      billingCycle: 'MONTHLY',
      selectedGatewayCode: 'STRIPE',
      termsAcceptedVersion: '2026.1',
      branchName: 'Home Kitchen',
      city: 'London',
      postcodeSector: 'E1',
      streetAddress: '99 Commercial Street, London E1 6BG',
      contactPersonName: 'OTP Lock Owner',
      contactPersonPhone: '+44-20-7946-0701',
      ownerName: 'OTP Lock Owner',
      ownerEmail,
      ownerPassword: 'Password123!',
    };

    const attempt1 = await client.post<{
      code: string;
    }>('/api/brands/register', baseRegPayload);
    expect(attempt1.status).toBe(401);

    const attempt2 = await client.post<{
      code: string;
    }>('/api/brands/register', baseRegPayload);
    expect(attempt2.status).toBe(401);

    const attempt3 = await client.post<{
      code: string;
    }>('/api/brands/register', baseRegPayload);
    expect(attempt3.status).toBe(403);
    expect(attempt3.body.code).toBe('OTP_MAX_ATTEMPTS_EXCEEDED');
  });

  it('blocks TEAM_POS routes (403 MODULE_NOT_ENABLED) for HOME_KITCHEN brands and manages saved B2B payment cards', async () => {
    const suffix = randomUUID().slice(0, 8);
    const handle = `home-solo-${suffix}`;
    const ownerEmail = `solo-${suffix}@example.com`;
    const ownerPassword = 'Password123!';

    const regRes = await registerBrandWithOtp(client, {
      brandName: `Solo Home Chef ${suffix}`,
      handle,
      brandType: 'HOME_KITCHEN',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_HOME_STARTER_PLAN,
      branchName: 'Solo Kitchen',
      city: 'Bristol',
      postcodeSector: 'BS8',
      streetAddress: '18 Pembroke Road, Bristol BS8 3BB',
      contactPersonName: 'Solo Chef',
      contactPersonPhone: '+44-117-496-0812',
      ownerName: 'Solo Chef',
      ownerEmail,
      ownerPassword,
    });
    expect(regRes.status).toBe(201);
    const soloToken = await loginPosStaff(client, {
      brandHandle: handle,
      identifier: ownerEmail,
      password: ownerPassword,
      branchId: regRes.body.branchId,
    });
    // HOME_KITCHEN does not have TEAM_POS enabled -> /pos/roles and /pos/staff return 403 MODULE_NOT_ENABLED
    const rolesBlocked = await client.get<{
      code: string;
    }>('/api/pos/roles', {
      token: soloToken,
    });
    expect(rolesBlocked.status).toBe(403);
    expect(rolesBlocked.body.code).toBe('MODULE_NOT_ENABLED');

    const staffBlocked = await client.get<{
      code: string;
    }>('/api/pos/staff', {
      token: soloToken,
    });
    expect(staffBlocked.status).toBe(403);
    expect(staffBlocked.body.code).toBe('MODULE_NOT_ENABLED');

    // Subscription & saved card CRUD still work via LEDGER module
    const subRes = await client.get<{
      planCode: string;
      lockedFreeTurnoverShieldAmount: string;
    }>('/api/billing/subscription', {
      token: soloToken,
    });
    expect(subRes.status).toBe(200);
    expect(subRes.body.planCode).toBe('GB_HOME_STARTER');
    expect([
      '1000.00',
      '0.00',
    ]).toContain(subRes.body.lockedFreeTurnoverShieldAmount);

    const addCard = await client.post<{
      cardId: string;
    }>(
      '/api/billing/cards',
      {
        gatewayCode: 'STRIPE',
        paymentMethodToken: 'pm_tok_mastercard_8899',
        cardBrand: 'MASTERCARD',
        last4: '8899',
        expiryMonth: 8,
        expiryYear: 2029,
        holderName: 'Solo Chef',
        billingPostcode: 'BS8',
        setAsPrimary: true,
      },
      {
        token: soloToken,
      },
    );
    expect(addCard.status).toBe(201);

    const listCards = await client.get<{
      cards: Array<{
        id: string;
        last4: string;
      }>;
    }>('/api/billing/cards', {
      token: soloToken,
    });
    expect(listCards.status).toBe(200);
    expect(listCards.body.cards.some((c) => c.id === addCard.body.cardId)).toBe(true);

    const setPrimary = await client.patch(
      `/api/billing/cards/${addCard.body.cardId}/primary`,
      {},
      {
        token: soloToken,
      },
    );
    expect(setPrimary.status).toBe(200);

    const delCard = await client.delete(`/api/billing/cards/${addCard.body.cardId}`, {
      token: soloToken,
    });
    expect(delCard.status).toBe(200);

    // Reject unknown/invalid add-on module key during registration (400 INVALID_ADDON_MODULE)
    const invalidAddonReg = await registerBrandWithOtp(client, {
      brandName: `Invalid Addon Chef ${suffix}`,
      handle: `inv-addon-${suffix}`,
      brandType: 'HOME_KITCHEN',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_HOME_STARTER_PLAN,
      addonModuleKeys: [
        'NON_EXISTENT_MODULE',
      ],
      branchName: 'Addon Kitchen',
      city: 'Bristol',
      postcodeSector: 'BS8',
      streetAddress: '20 Pembroke Road, Bristol BS8 3BB',
      contactPersonName: 'Addon Chef',
      contactPersonPhone: '+44-117-496-0813',
      ownerName: 'Addon Chef',
      ownerEmail: `inv-addon-${suffix}@example.com`,
      ownerPassword,
    });
    expect(invalidAddonReg.status).toBe(400);
  });

  it('enables LOYALTY add-on module during HOME_KITCHEN onboarding and unlocks merchant loyalty policy', async () => {
    const suffix = randomUUID().slice(0, 8);
    const addonHandle = `home-loyalty-${suffix}`;
    const addonEmail = `addon-${suffix}@example.com`;
    const ownerPassword = 'Password123!';

    const addonReg = await registerBrandWithOtp(client, {
      brandName: `Loyalty Home Chef ${suffix}`,
      handle: addonHandle,
      brandType: 'HOME_KITCHEN',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_HOME_STARTER_PLAN,
      addonModuleKeys: [
        'LOYALTY',
      ],
      branchName: 'Loyalty Kitchen',
      city: 'Bristol',
      postcodeSector: 'BS8',
      streetAddress: '22 Pembroke Road, Bristol BS8 3BB',
      contactPersonName: 'Loyalty Chef',
      contactPersonPhone: '+44-117-496-0814',
      ownerName: 'Loyalty Chef',
      ownerEmail: addonEmail,
      ownerPassword,
    });
    expect(addonReg.status).toBe(201);

    const addonToken = await loginPosStaff(client, {
      brandHandle: addonHandle,
      identifier: addonEmail,
      password: ownerPassword,
      branchId: addonReg.body.branchId,
    });
    const unlockedLoyalty = await client.patch(
      '/api/loyalty/governance',
      {
        issuerScope: 'MERCHANT',
        brandId: addonReg.body.brandId,
        status: 'ACTIVE',
        freezeExpiry: false,
        statusReason: 'Enabled merchant loyalty add-on program',
      },
      {
        token: addonToken,
      },
    );
    expect(unlockedLoyalty.status).toBe(200);
  });

  it('places and resolves BrandRiskHold cases and manages dynamic PlatformStaffRole CRUD as PLATFORM_SUPER_ADMIN', async () => {
    const placeHold = await client.post<{
      holdId: string;
      caseReference: string;
    }>(
      '/api/billing/admin/risk-holds',
      {
        brandId: SEED_IDS.ZARAS_BRAND,
        caseCategory: 'COMPLIANCE_KYC_TAX',
        severity: 'MEDIUM',
        holdScope: 'PAYOUTS_ONLY',
        title: 'Routine hygiene certificate renewal check',
        merchantVisibleReason: 'Payouts paused pending updated council rating certificate.',
      },
      {
        token: adminToken,
      },
    );
    expect(placeHold.status).toBe(201);

    const resolveHold = await client.post<{
      holdId: string;
    }>(
      `/api/billing/admin/risk-holds/${placeHold.body.holdId}/resolve`,
      {
        nextStatus: 'RESOLVED_CLEARED',
        resolutionOutcome: 'Certificate verified and approved',
      },
      {
        token: adminToken,
      },
    );
    expect(resolveHold.status).toBe(200);

    const roleName = `OPS_AUDITOR_${randomUUID().slice(0, 6).toUpperCase()}`;
    const createRole = await client.post<{
      roleId: string;
    }>(
      '/api/admin/roles',
      {
        name: roleName,
        description: 'Compliance and billing auditor',
        permissions: [
          'platform:brand:read',
          'platform:compliance-log:read',
        ],
      },
      {
        token: adminToken,
      },
    );
    expect(createRole.status).toBe(201);

    const listRoles = await client.get<{
      roles: Array<{
        id: string;
        name: string;
      }>;
    }>('/api/admin/roles', {
      token: adminToken,
    });
    expect(listRoles.status).toBe(200);
    expect(listRoles.body.roles.some((r) => r.id === createRole.body.roleId)).toBe(true);

    const updateRole = await client.patch(
      `/api/admin/roles/${createRole.body.roleId}`,
      {
        description: 'Updated compliance auditor role',
        permissions: [
          'platform:brand:read',
          'platform:compliance-log:read',
          'platform:risk-hold:read',
        ],
      },
      {
        token: adminToken,
      },
    );
    expect(updateRole.status).toBe(200);

    const planCode = `GB_TEST_${randomUUID().slice(0, 6).toUpperCase()}`;
    const createPlan = await client.post<{
      planId: string;
    }>(
      '/api/billing/admin/plans',
      {
        countryCode: 'GB',
        currencyCode: 'GBP',
        brandType: 'CLOUD_KITCHEN',
        planCode,
        name: 'UK Cloud Test Plan',
        description: 'Integration test cloud kitchen tier',
        pricingModel: 'HYBRID',
        monthlyBaseFee: '59.00',
        commissionRatePercent: '7.50',
        freeTurnoverShieldAmount: '2000.00',
        includedModuleKeys: [
          'ORDERS_ONLINE',
          'CATALOG',
          'BRAND_CORE',
          'TEAM_POS',
          'LEDGER',
        ],
        sortOrder: 99,
      },
      {
        token: adminToken,
      },
    );
    expect(createPlan.status).toBe(200);

    const updatePlan = await client.post<{
      planId: string;
    }>(
      '/api/billing/admin/plans',
      {
        planId: createPlan.body.planId,
        countryCode: 'GB',
        currencyCode: 'GBP',
        brandType: 'CLOUD_KITCHEN',
        planCode,
        name: 'UK Cloud Test Plan v2',
        pricingModel: 'HYBRID',
        monthlyBaseFee: '69.00',
        commissionRatePercent: '7.50',
        freeTurnoverShieldAmount: '2000.00',
        includedModuleKeys: [
          'ORDERS_ONLINE',
          'CATALOG',
          'BRAND_CORE',
          'TEAM_POS',
          'LEDGER',
        ],
      },
      {
        token: adminToken,
      },
    );
    expect(updatePlan.status).toBe(200);

    const listPolicies = await client.get<{
      plans: Array<{
        id: string;
        name: string;
      }>;
    }>('/api/billing/admin/policies?countryCode=GB', {
      token: adminToken,
    });
    expect(listPolicies.status).toBe(200);
    expect(
      listPolicies.body.plans.some(
        (p) => p.id === createPlan.body.planId && p.name === 'UK Cloud Test Plan v2',
      ),
    ).toBe(true);

    const listHolds = await client.get<{
      holds: Array<{
        id: string;
      }>;
    }>('/api/billing/admin/risk-holds', {
      token: adminToken,
    });
    expect(listHolds.status).toBe(200);
    expect(listHolds.body.holds.some((h) => h.id === placeHold.body.holdId)).toBe(true);

    const listLogs = await client.get<{
      logs: unknown[];
    }>('/api/billing/admin/compliance-logs', {
      token: adminToken,
    });
    expect(listLogs.status).toBe(200);

    const listLegal = await client.get<{
      agreements: unknown[];
    }>('/api/billing/admin/legal-agreements?countryCode=GB', {
      token: adminToken,
    });
    expect(listLegal.status).toBe(200);
    expect(listLegal.body.agreements.length).toBeGreaterThan(0);

    const listStaff = await client.get<{
      staff: Array<{
        id: string;
      }>;
    }>('/api/admin/staff', {
      token: adminToken,
    });
    expect(listStaff.status).toBe(200);
    expect(listStaff.body.staff.some((s) => s.id === SEED_IDS.PLATFORM_ADMIN)).toBe(true);

    const upsertDiscount = await client.post(
      '/api/billing/admin/discounts',
      {
        countryCode: 'AE',
        currencyCode: 'AED',
        name: 'UAE Launch Policy',
        halfYearlyDiscountPercent: '10.00',
        yearlyDiscountPercent: '20.00',
        launchPromoPercent: '50.00',
        launchPromoMonths: 6,
        referralBonusPercent: '5.00',
      },
      {
        token: adminToken,
      },
    );
    expect([
      200,
      409,
    ]).toContain(upsertDiscount.status);

    const pubAgreement = await client.post(
      '/api/billing/admin/legal-agreements',
      {
        countryCode: 'AE',
        agreementType: 'MERCHANT_SERVICE_AGREEMENT',
        version: '2026.1',
        locale: 'en-AE',
        title: 'UAE Merchant Service Agreement v2026.1',
        summaryOfChanges: 'Initial regional release',
        contentMarkdown:
          '# UAE Merchant Terms\n1. Statutory notice is 30 days.\n2. Governing law DIFC.',
        governingLawJurisdiction: 'DIFC Dubai',
        disputeResolutionVenue: 'DIFC-LCIA',
        feeChangeNoticeDays: 30,
        deactivationNoticeDays: 14,
        payoutHoldMaxDays: 15,
        requiresExplicitScrollToBottom: true,
      },
      {
        token: adminToken,
      },
    );
    expect(pubAgreement.status).toBe(201);

    const customHandle = `custom-ent-${randomUUID().slice(0, 6)}`;
    const customReg = await registerBrandWithOtp(client, {
      brandName: `Custom Enterprise ${customHandle}`,
      handle: customHandle,
      brandType: 'MULTI_BRANCH',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_MULTI_CUSTOM_QUOTE_PLAN,
      branchName: 'Enterprise HQ',
      city: 'London',
      postcodeSector: 'SW1',
      streetAddress: '100 Victoria Street, London SW1E 5JL',
      contactPersonName: 'Enterprise Lead',
      contactPersonPhone: '+44-20-7946-0611',
      ownerName: 'Enterprise Lead',
      ownerEmail: `ent-${customHandle}@example.com`,
      ownerPassword: 'Password123!',
    });
    expect(customReg.status).toBe(201);

    const activateQuote = await client.post(
      `/api/billing/admin/subscriptions/${customReg.body.brandId}/activate-quote`,
      {
        monthlyBaseFee: '249.00',
        commissionRatePercent: '4.25',
        freeTurnoverShieldAmount: '12000.00',
        commitmentMonths: 12,
        auditReason: 'Approved enterprise multi-site rate schedule',
      },
      {
        token: adminToken,
      },
    );
    expect(activateQuote.status).toBe(200);

    const noticeBlockedByLock = await client.post(
      `/api/billing/admin/subscriptions/${customReg.body.brandId}/issue-notice`,
      {
        noticeType: 'FEE_CHANGE',
        reason: 'Attempted fee increase during active commitment lock',
      },
      {
        token: adminToken,
      },
    );
    expect(noticeBlockedByLock.status).toBe(409);

    const assignAdminRole = await client.post(
      `/api/admin/staff/${SEED_IDS.PLATFORM_ADMIN}/role`,
      {
        platformStaffRoleId: SEED_IDS.PLATFORM_SUPER_ADMIN_ROLE,
      },
      {
        token: adminToken,
      },
    );
    expect(assignAdminRole.status).toBe(200);

    const delRole = await client.delete(`/api/admin/roles/${createRole.body.roleId}`, {
      token: adminToken,
    });
    expect(delRole.status).toBe(200);
  });
});
