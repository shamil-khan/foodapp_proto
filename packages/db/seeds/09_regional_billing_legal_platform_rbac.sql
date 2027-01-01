INSERT INTO
  "PlatformStaffRole" (
    "id",
    "name",
    "description",
    "isSystemRole",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    '90000000-0000-4000-8000-000000000001',
    'PLATFORM_SUPER_ADMIN',
    'Unrestricted platform administration across billing, legal agreements, risk holds, and support',
    TRUE,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '90000000-0000-4000-8000-000000000002',
    'PLATFORM_BILLING_FINANCE',
    'Manages regional billing plans, add-ons, discount policies, payment gateways, and custom quotes',
    TRUE,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '90000000-0000-4000-8000-000000000003',
    'PLATFORM_COMPLIANCE_LEGAL',
    'Manages regional legal agreements, statutory notices, risk holds, and compliance audit logs',
    TRUE,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '90000000-0000-4000-8000-000000000004',
    'PLATFORM_SUPPORT_OPS',
    'Executes brand-authorized JIT support tickets and terminal hardware provisioning',
    TRUE,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "PlatformStaffRolePermission" (
    "platformStaffRoleId",
    "permission",
    "createdBy",
    "updatedBy"
  )
SELECT
  psr."id",
  p.permission,
  pg_temp.seed_actor (),
  pg_temp.seed_actor ()
FROM
  "PlatformStaffRole" psr
  JOIN (
    VALUES
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:brand:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:brand:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:brand:status-update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:brand:notice-issue'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:risk-hold:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:risk-hold:place'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:risk-hold:resolve'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:compliance-log:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:loyalty:audit'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-plan:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-plan:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-plan:update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-plan:delete'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-addon:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-addon:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-addon:update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-addon:delete'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-discount:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-discount:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-discount:update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:billing-discount:delete'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:payment-gateway:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:payment-gateway:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:payment-gateway:update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:payment-gateway:delete'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:custom-quote:approve'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:legal-agreement:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:legal-agreement:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:legal-agreement:update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:role:read'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:role:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:role:update'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:role:delete'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:staff:assign-role'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:terminal:create'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:support:catalog-override'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:support:branch-override'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:support:billing-settle'
      ),
      (
        'PLATFORM_SUPER_ADMIN',
        'platform:support:loyalty-policy'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:brand:read'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-plan:read'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-plan:create'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-plan:update'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-plan:delete'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-addon:read'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-addon:create'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-addon:update'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-addon:delete'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-discount:read'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-discount:create'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-discount:update'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:billing-discount:delete'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:payment-gateway:read'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:payment-gateway:create'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:payment-gateway:update'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:payment-gateway:delete'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:custom-quote:approve'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:compliance-log:read'
      ),
      (
        'PLATFORM_BILLING_FINANCE',
        'platform:support:billing-settle'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:brand:read'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:brand:status-update'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:brand:notice-issue'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:risk-hold:read'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:risk-hold:place'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:risk-hold:resolve'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:compliance-log:read'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:loyalty:audit'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:legal-agreement:read'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:legal-agreement:create'
      ),
      (
        'PLATFORM_COMPLIANCE_LEGAL',
        'platform:legal-agreement:update'
      ),
      (
        'PLATFORM_SUPPORT_OPS',
        'platform:brand:read'
      ),
      (
        'PLATFORM_SUPPORT_OPS',
        'platform:terminal:create'
      ),
      (
        'PLATFORM_SUPPORT_OPS',
        'platform:support:catalog-override'
      ),
      (
        'PLATFORM_SUPPORT_OPS',
        'platform:support:branch-override'
      ),
      (
        'PLATFORM_SUPPORT_OPS',
        'platform:support:loyalty-policy'
      )
  ) AS p (role_name, permission) ON psr."name" = p.role_name
ON CONFLICT DO NOTHING;


UPDATE "User"
SET
  "platformStaffRoleId" = '90000000-0000-4000-8000-000000000001'::UUID
WHERE
  "role" = 'PLATFORM_ADMIN'
  AND "platformStaffRoleId" IS NULL;


INSERT INTO
  "BillingPlanPolicy" (
    "id",
    "countryCode",
    "currencyCode",
    "brandType",
    "planCode",
    "name",
    "description",
    "pricingModel",
    "monthlyBaseFee",
    "commissionRatePercent",
    "freeTurnoverShieldAmount",
    "includedModuleKeys",
    "sortOrder",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    '81000000-0000-4000-8000-000000000001',
    'GB',
    'GBP',
    'HOME_KITCHEN',
    'GB_HOME_STARTER',
    'UK Home Kitchen Starter',
    'Commission-only starter with residential pickup privacy & free turnover shield',
    'COMMISSION_ONLY',
    0.00,
    10.00,
    1000.00,
    'ORDERS_ONLINE,CATALOG,BRAND_CORE,HOME_PICKUP,LEDGER',
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000002',
    'GB',
    'GBP',
    'CLOUD_KITCHEN',
    'GB_CLOUD_PRO',
    'UK Cloud Kitchen Pro',
    'Delivery-first cloud kitchen with multi-staff POS/KDS & free turnover shield',
    'HYBRID',
    39.00,
    8.50,
    2500.00,
    'ORDERS_ONLINE,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    20,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000003',
    'GB',
    'GBP',
    'SINGLE_BRANCH',
    'GB_SINGLE_RESTAURANT',
    'UK Single-Branch Restaurant',
    'Full dine-in, takeaway, online ordering, POS team PBAC & free turnover shield',
    'HYBRID',
    59.00,
    7.50,
    3000.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    30,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000004',
    'GB',
    'GBP',
    'MULTI_BRANCH',
    'GB_MULTI_STANDARD',
    'UK Multi-Branch Standard',
    'Unlimited branches, centralized catalog & pricing policy, and free turnover shield',
    'HYBRID',
    129.00,
    6.50,
    5000.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER,MULTI_BRANCH',
    40,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000005',
    'GB',
    'GBP',
    'MULTI_BRANCH',
    'GB_MULTI_CUSTOM_QUOTE',
    'UK Multi-Branch Custom Quote',
    'Bespoke enterprise rates, custom SLA & tailored commission schedule',
    'CUSTOM_QUOTE',
    0.00,
    0.00,
    0.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER,MULTI_BRANCH',
    50,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000011',
    'PK',
    'PKR',
    'HOME_KITCHEN',
    'PK_HOME_STARTER',
    'Pakistan Home Chef Starter',
    'Zero monthly fee starter for home chefs with pickup privacy & PKR turnover shield',
    'COMMISSION_ONLY',
    0.00,
    9.00,
    100000.00,
    'ORDERS_ONLINE,CATALOG,BRAND_CORE,HOME_PICKUP,LEDGER',
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000012',
    'PK',
    'PKR',
    'CLOUD_KITCHEN',
    'PK_CLOUD_PRO',
    'Pakistan Cloud Kitchen Pro',
    'Delivery-only kitchen plan with KDS/staff terminals & PKR free turnover shield',
    'HYBRID',
    6500.00,
    8.00,
    200000.00,
    'ORDERS_ONLINE,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    20,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000013',
    'PK',
    'PKR',
    'SINGLE_BRANCH',
    'PK_SINGLE_RESTAURANT',
    'Pakistan Single-Branch Restaurant',
    'Complete dine-in, takeaway, delivery & POS team plan with PKR free turnover shield',
    'HYBRID',
    9500.00,
    7.00,
    250000.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    30,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000014',
    'PK',
    'PKR',
    'MULTI_BRANCH',
    'PK_MULTI_STANDARD',
    'Pakistan Multi-Branch Standard',
    'Multi-city restaurant chain plan with centralized catalog & PKR turnover shield',
    'HYBRID',
    22000.00,
    6.00,
    500000.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER,MULTI_BRANCH',
    40,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000015',
    'PK',
    'PKR',
    'MULTI_BRANCH',
    'PK_MULTI_CUSTOM_QUOTE',
    'Pakistan Multi-Branch Custom Quote',
    'Custom enterprise rates & dedicated account SLA for large restaurant groups',
    'CUSTOM_QUOTE',
    0.00,
    0.00,
    0.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER,MULTI_BRANCH',
    50,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000021',
    'US',
    'USD',
    'SINGLE_BRANCH',
    'US_SINGLE_RESTAURANT',
    'US Single-Branch Restaurant',
    'Full single-location restaurant POS & online ordering with USD turnover shield',
    'HYBRID',
    79.00,
    7.50,
    4000.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    30,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000031',
    'CA',
    'CAD',
    'SINGLE_BRANCH',
    'CA_SINGLE_RESTAURANT',
    'Canada Single-Branch Restaurant',
    'Full single-location restaurant POS & online ordering with CAD turnover shield',
    'HYBRID',
    99.00,
    7.50,
    5000.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    30,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '81000000-0000-4000-8000-000000000041',
    'AU',
    'AUD',
    'SINGLE_BRANCH',
    'AU_SINGLE_RESTAURANT',
    'Australia Single-Branch Restaurant',
    'Full single-location restaurant POS & online ordering with AUD turnover shield',
    'HYBRID',
    109.00,
    7.50,
    5500.00,
    'ORDERS_ONLINE,ORDERS_DINE_IN,CATALOG,BRAND_CORE,TEAM_POS,LEDGER',
    30,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "BillingAddonPolicy" (
    "countryCode",
    "currencyCode",
    "moduleKey",
    "name",
    "description",
    "monthlyFee",
    "perOrderFee",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    'GB',
    'GBP',
    'LOYALTY',
    'Loyalty & Rewards Program',
    'Customer points wallet and merchant rebate offsets',
    15.00,
    0.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'PK',
    'PKR',
    'LOYALTY',
    'Loyalty & Rewards Program (PKR)',
    'Customer points wallet and merchant rebate offsets',
    2500.00,
    0.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'US',
    'USD',
    'LOYALTY',
    'Loyalty & Rewards Program (USD)',
    'Customer points wallet and merchant rebate offsets',
    19.00,
    0.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "BillingDiscountPolicy" (
    "countryCode",
    "currencyCode",
    "name",
    "halfYearlyDiscountPercent",
    "yearlyDiscountPercent",
    "launchPromoPercent",
    "launchPromoMonths",
    "referralBonusPercent",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    'GB',
    'GBP',
    'UK Launch 50% Off (6 Months)',
    10.00,
    20.00,
    50.00,
    6,
    5.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'PK',
    'PKR',
    'Pakistan Launch 50% Off (6 Months)',
    10.00,
    20.00,
    50.00,
    6,
    5.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'US',
    'USD',
    'US Launch 50% Off (6 Months)',
    10.00,
    20.00,
    50.00,
    6,
    5.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'CA',
    'CAD',
    'Canada Launch 50% Off (6 Months)',
    10.00,
    20.00,
    50.00,
    6,
    5.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'AU',
    'AUD',
    'Australia Launch 50% Off (6 Months)',
    10.00,
    20.00,
    50.00,
    6,
    5.00,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "RegionalPaymentGatewayPolicy" (
    "countryCode",
    "currencyCode",
    "gatewayCode",
    "displayName",
    "supportedMethods",
    "isDefaultForRegion",
    "sortOrder",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    'GB',
    'GBP',
    'STRIPE',
    'Stripe Cards & Direct Debit (UK)',
    'CARD,DIRECT_DEBIT',
    TRUE,
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'GB',
    'GBP',
    'GOCARDLESS',
    'GoCardless UK Bank Debit',
    'DIRECT_DEBIT',
    FALSE,
    20,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'PK',
    'PKR',
    'PAYFAST',
    'PayFast Cards & Raast (Pakistan)',
    'CARD,RAAST',
    TRUE,
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'PK',
    'PKR',
    'SAFEPAY',
    'Safepay Pakistan Checkout & IBAN',
    'CARD,IBAN_TRANSFER',
    FALSE,
    20,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'US',
    'USD',
    'STRIPE',
    'Stripe US Cards & ACH',
    'CARD,ACH',
    TRUE,
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'CA',
    'CAD',
    'STRIPE',
    'Stripe Canada Cards & EFT',
    'CARD,EFT',
    TRUE,
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    'AU',
    'AUD',
    'STRIPE',
    'Stripe Australia Cards & BECS',
    'CARD,BECS',
    TRUE,
    10,
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "RegionalLegalAgreement" (
    "id",
    "countryCode",
    "agreementType",
    "version",
    "locale",
    "title",
    "summaryOfChanges",
    "contentMarkdown",
    "contentSha256",
    "governingLawJurisdiction",
    "disputeResolutionVenue",
    "feeChangeNoticeDays",
    "deactivationNoticeDays",
    "payoutHoldMaxDays",
    "requiresExplicitScrollToBottom",
    "effectiveFrom",
    "publishedByUserId",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    '82000000-0000-4000-8000-000000000001',
    'GB',
    'MERCHANT_SERVICE_AGREEMENT',
    '2026.1',
    'en-GB',
    'UK Merchant Service Agreement & Notice Schedule (v2026.1)',
    'Initial UK merchant service terms with 30-day fee notice & 14-day deactivation notice.',
    E'## UK Merchant Service Agreement\n1. Subscription rates remain locked until commitmentEndsAt.\n2. FoodApp provides 30 days advance notice for any post-commitment fee updates and 14 days advance notice prior to non-fraud deactivation.',
    encode(sha256('UK-MSA-2026.1'::bytea), 'hex'),
    'England and Wales',
    'LCIA Arbitration, London, United Kingdom',
    30,
    14,
    15,
    FALSE,
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    '00000000-0000-4000-8000-000000000001',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '82000000-0000-4000-8000-000000000002',
    'PK',
    'MERCHANT_SERVICE_AGREEMENT',
    '2026.1',
    'en-PK',
    'Pakistan Merchant Service Agreement & Notice Schedule (v2026.1)',
    'Initial Pakistan PKR merchant terms with 30-day fee notice & 14-day deactivation notice.',
    E'## Pakistan Merchant Service Agreement\n1. PKR subscription and commission rates remain locked until commitmentEndsAt.\n2. FoodApp provides 30 days advance written notice for post-commitment fee adjustments and 14 days notice prior to non-fraud deactivation.',
    encode(sha256('PK-MSA-2026.1'::bytea), 'hex'),
    'Islamic Republic of Pakistan',
    'Arbitration Act 1940, Karachi / Lahore, Pakistan',
    30,
    14,
    15,
    FALSE,
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    '00000000-0000-4000-8000-000000000001',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '82000000-0000-4000-8000-000000000003',
    'US',
    'MERCHANT_SERVICE_AGREEMENT',
    '2026.1',
    'en-US',
    'US Merchant Service Agreement & Notice Schedule (v2026.1)',
    'Initial US USD merchant terms.',
    E'## US Merchant Service Agreement\n1. USD subscription terms remain locked until commitmentEndsAt.\n2. 30 days advance notice for fee changes; 14 days advance notice for non-fraud deactivation.',
    encode(sha256('US-MSA-2026.1'::bytea), 'hex'),
    'State of Delaware, United States',
    'AAA Commercial Arbitration, Wilmington, DE',
    30,
    14,
    15,
    FALSE,
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    '00000000-0000-4000-8000-000000000001',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '82000000-0000-4000-8000-000000000004',
    'CA',
    'MERCHANT_SERVICE_AGREEMENT',
    '2026.1',
    'en-CA',
    'Canada Merchant Service Agreement & Notice Schedule (v2026.1)',
    'Initial Canada CAD merchant terms.',
    E'## Canada Merchant Service Agreement\n1. CAD subscription terms remain locked until commitmentEndsAt.\n2. 30 days advance notice for fee changes; 14 days advance notice for non-fraud deactivation.',
    encode(sha256('CA-MSA-2026.1'::bytea), 'hex'),
    'Province of Ontario, Canada',
    'ADRIC Commercial Arbitration, Toronto, ON',
    30,
    14,
    15,
    FALSE,
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    '00000000-0000-4000-8000-000000000001',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '82000000-0000-4000-8000-000000000005',
    'AU',
    'MERCHANT_SERVICE_AGREEMENT',
    '2026.1',
    'en-AU',
    'Australia Merchant Service Agreement & Notice Schedule (v2026.1)',
    'Initial Australia AUD merchant terms.',
    E'## Australia Merchant Service Agreement\n1. AUD subscription terms remain locked until commitmentEndsAt.\n2. 30 days advance notice for fee changes; 14 days advance notice for non-fraud deactivation.',
    encode(sha256('AU-MSA-2026.1'::bytea), 'hex'),
    'State of New South Wales, Australia',
    'ACICA Commercial Arbitration, Sydney, NSW',
    30,
    14,
    15,
    FALSE,
    CURRENT_TIMESTAMP - INTERVAL '1 day',
    '00000000-0000-4000-8000-000000000001',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "BrandSubscription" (
    "brandId",
    "planId",
    "planCode",
    "countryCode",
    "currencyCode",
    "brandType",
    "billingCycle",
    "lockedMonthlyBaseFee",
    "lockedCommissionRatePercent",
    "lockedFreeTurnoverShieldAmount",
    "lockedDiscountPercent",
    "promoEndsAt",
    "commitmentEndsAt",
    "subscriptionStatus",
    "createdBy",
    "updatedBy"
  )
SELECT
  b."id",
  p."id",
  p."planCode",
  b."countryCode",
  b."currencyCode",
  b."brandType",
  'MONTHLY'::"BillingCycle",
  p."monthlyBaseFee",
  p."commissionRatePercent",
  p."freeTurnoverShieldAmount",
  50.00,
  CURRENT_TIMESTAMP + INTERVAL '6 months',
  CURRENT_TIMESTAMP + INTERVAL '6 months',
  'ACTIVE'::"BrandSubscriptionStatus",
  pg_temp.seed_actor (),
  pg_temp.seed_actor ()
FROM
  "Brand" b
  JOIN "BillingPlanPolicy" p ON p."countryCode" = b."countryCode"
  AND p."brandType" = b."brandType"
  AND p."pricingModel" <> 'CUSTOM_QUOTE'
ON CONFLICT DO NOTHING;


INSERT INTO
  "BrandDiscountPreset" (
    "brandId",
    "label",
    "discountType",
    "discountValue",
    "sortOrder",
    "createdBy",
    "updatedBy"
  )
SELECT
  b."id",
  preset.label,
  preset.discount_type::"DiscountType",
  preset.discount_value,
  preset.sort_order,
  pg_temp.seed_actor (),
  pg_temp.seed_actor ()
FROM
  "Brand" b
  CROSS JOIN (
    VALUES
      ('Staff Meal', 'PERCENTAGE', 50.00, 10),
      (
        'Regular Guest',
        'PERCENTAGE',
        10.00,
        20
      ),
      (
        'Peak Wait Apology',
        'PERCENTAGE',
        15.00,
        30
      ),
      (
        'Manager Courtesy',
        'FIXED_AMOUNT',
        5.00,
        40
      )
  ) AS preset (
    label,
    discount_type,
    discount_value,
    sort_order
  )
WHERE
  b."enableCustomerDiscounts" = TRUE
ON CONFLICT DO NOTHING;
