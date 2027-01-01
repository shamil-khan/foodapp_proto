-- 1. CREATE ENUMS FOR BRAND TYPE, BILLING, LEGAL AGREEMENTS & RISK HOLDS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BrandType') THEN
    CREATE TYPE "BrandType" AS ENUM (
      'SINGLE_BRANCH',
      'MULTI_BRANCH',
      'CLOUD_KITCHEN',
      'HOME_KITCHEN'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BillingPricingModel') THEN
    CREATE TYPE "BillingPricingModel" AS ENUM (
      'FLAT_SUBSCRIPTION',
      'COMMISSION_ONLY',
      'HYBRID',
      'CUSTOM_QUOTE'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BillingCycle') THEN
    CREATE TYPE "BillingCycle" AS ENUM (
      'MONTHLY',
      'HALF_YEARLY',
      'YEARLY',
      'CUSTOM'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BrandSubscriptionStatus') THEN
    CREATE TYPE "BrandSubscriptionStatus" AS ENUM (
      'ACTIVE',
      'PENDING_CUSTOM_QUOTE',
      'NOTICE_PERIOD',
      'FRAUD_HOLD',
      'SUSPENDED'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LegalAgreementType') THEN
    CREATE TYPE "LegalAgreementType" AS ENUM (
      'MERCHANT_SERVICE_AGREEMENT',
      'DATA_PRIVACY_ADDENDUM',
      'SLA_AND_NOTICE_SCHEDULE'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RiskHoldCategory') THEN
    CREATE TYPE "RiskHoldCategory" AS ENUM (
      'MALICIOUS_FRAUD',
      'COMPLIANCE_KYC_TAX',
      'PLATFORM_LOOPHOLE_ABUSE',
      'CHARGEBACK_SPIKE',
      'UNPAID_SUBSCRIPTION_ARREARS'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RiskHoldSeverity') THEN
    CREATE TYPE "RiskHoldSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RiskHoldScope') THEN
    CREATE TYPE "RiskHoldScope" AS ENUM (
      'PAYOUTS_ONLY',
      'NEW_ORDERS_AND_PAYOUTS',
      'FULL_BRAND_FREEZE'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RiskHoldStatus') THEN
    CREATE TYPE "RiskHoldStatus" AS ENUM (
      'ACTIVE_HOLD',
      'EVIDENCE_REQUESTED',
      'UNDER_REVIEW',
      'RESOLVED_CLEARED',
      'ESCALATED_DEACTIVATED'
    );
  END IF;
END $$;


-- 2. DROP UNUSED PaymentConfig STUB & UNIMPLEMENTED Order.diningTableId
DROP TABLE IF EXISTS "PaymentConfig" CASCADE;


DROP TYPE IF EXISTS "PaymentPolicy" CASCADE;


ALTER TABLE "Order"
DROP CONSTRAINT IF EXISTS fk_order_table;


ALTER TABLE "Order"
DROP COLUMN IF EXISTS "diningTableId";


-- 3. EVOLVE "Brand" WITH BrandType, TAX/LEGAL/GATEWAY/RISK-HOLD & SILENT RECOVERY KEYPAIR COLUMNS
ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "brandType" "BrandType",
ADD COLUMN IF NOT EXISTS "legalEntityName" VARCHAR(160),
ADD COLUMN IF NOT EXISTS "companyRegistrationNumber" VARCHAR(64),
ADD COLUMN IF NOT EXISTS "enableCustomerDiscounts" BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS "isVatRegistered" BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS "billingEmail" VARCHAR(160),
ADD COLUMN IF NOT EXISTS "referralPartnerCode" VARCHAR(64),
ADD COLUMN IF NOT EXISTS "selectedGatewayCode" VARCHAR(32),
ADD COLUMN IF NOT EXISTS "payoutAccountId" VARCHAR(128),
ADD COLUMN IF NOT EXISTS "termsAcceptedVersion" VARCHAR(32),
ADD COLUMN IF NOT EXISTS "termsAcceptedAt" TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS "acceptedIp" VARCHAR(64),
ADD COLUMN IF NOT EXISTS "acceptedUserAgent" VARCHAR(255),
ADD COLUMN IF NOT EXISTS "isPayoutHeld" BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS "activeRiskHoldCount" INT NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "recoveryPublicKey" TEXT,
ADD COLUMN IF NOT EXISTS "recoveryPrivateKeyEncrypted" TEXT,
ADD COLUMN IF NOT EXISTS "recoveryKeyVersion" INT NOT NULL DEFAULT 1;


UPDATE "Brand" b
SET
  "brandType" = CASE
    WHEN EXISTS (
      SELECT
        1
      FROM
        "BrandBranch" br
      WHERE
        br."brandId" = b."id"
        AND br."kitchenType" = 'HOME_KITCHEN'
    ) THEN 'HOME_KITCHEN'::"BrandType"
    WHEN EXISTS (
      SELECT
        1
      FROM
        "BrandBranch" br
      WHERE
        br."brandId" = b."id"
        AND br."kitchenType" = 'CLOUD_KITCHEN'
    ) THEN 'CLOUD_KITCHEN'::"BrandType"
    WHEN (
      SELECT
        count(*)
      FROM
        "BrandBranch" br
      WHERE
        br."brandId" = b."id"
    ) > 1 THEN 'MULTI_BRANCH'::"BrandType"
    ELSE 'SINGLE_BRANCH'::"BrandType"
  END,
  "isVatRegistered" = (b."vatNumber" IS NOT NULL),
  "billingEmail" = coalesce(
    b."billingEmail",
    'billing@' || b."handle" || '.example.com'
  ),
  "selectedGatewayCode" = coalesce(
    b."selectedGatewayCode",
    CASE
      WHEN b."countryCode" = 'PK' THEN 'PAYFAST'
      ELSE 'STRIPE'
    END
  ),
  "termsAcceptedVersion" = coalesce(b."termsAcceptedVersion", '2026.1'),
  "termsAcceptedAt" = coalesce(b."termsAcceptedAt", CURRENT_TIMESTAMP),
  "acceptedIp" = coalesce(b."acceptedIp", '127.0.0.1'),
  "recoveryPublicKey" = coalesce(
    b."recoveryPublicKey",
    'seed-pub-' || b."id"::TEXT
  ),
  "recoveryPrivateKeyEncrypted" = coalesce(
    b."recoveryPrivateKeyEncrypted",
    'seed-priv-' || b."id"::TEXT
  )
WHERE
  b."brandType" IS NULL;


ALTER TABLE "Brand"
ALTER COLUMN "brandType"
SET NOT NULL,
ALTER COLUMN "billingEmail"
SET NOT NULL,
ALTER COLUMN "selectedGatewayCode"
SET NOT NULL,
ALTER COLUMN "termsAcceptedVersion"
SET NOT NULL,
ALTER COLUMN "termsAcceptedAt"
SET NOT NULL,
ALTER COLUMN "acceptedIp"
SET NOT NULL,
ALTER COLUMN "recoveryPublicKey"
SET NOT NULL,
ALTER COLUMN "recoveryPrivateKeyEncrypted"
SET NOT NULL;


ALTER TABLE "Brand"
DROP COLUMN IF EXISTS "platformFeeRate";


-- 4. MIGRATE BrandBranch.kitchenType -> BrandBranch.brandType
ALTER TABLE "BrandBranch"
ADD COLUMN IF NOT EXISTS "brandType" "BrandType";


UPDATE "BrandBranch" br
SET
  "brandType" = CASE
    WHEN br."kitchenType" = 'HOME_KITCHEN' THEN 'HOME_KITCHEN'::"BrandType"
    WHEN br."kitchenType" = 'CLOUD_KITCHEN' THEN 'CLOUD_KITCHEN'::"BrandType"
    ELSE (
      SELECT
        b."brandType"
      FROM
        "Brand" b
      WHERE
        b."id" = br."brandId"
    )
  END
WHERE
  br."brandType" IS NULL;


ALTER TABLE "BrandBranch"
ALTER COLUMN "brandType"
SET NOT NULL;


ALTER TABLE "BrandBranch"
DROP COLUMN IF EXISTS "kitchenType";


DROP TYPE IF EXISTS "KitchenType" CASCADE;


-- 5. REGIONAL BILLING PLANS, ADD-ONS, DISCOUNTS & PAYMENT GATEWAY POLICIES
CREATE TABLE IF NOT EXISTS "BillingPlanPolicy" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "countryCode" VARCHAR(2) NOT NULL,
  "currencyCode" VARCHAR(3) NOT NULL,
  "brandType" "BrandType" NOT NULL,
  "planCode" VARCHAR(48) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "pricingModel" "BillingPricingModel" NOT NULL,
  "monthlyBaseFee" NUMERIC(12, 2) NOT NULL,
  "commissionRatePercent" NUMERIC(5, 2) NOT NULL,
  "freeTurnoverShieldAmount" NUMERIC(12, 2) NOT NULL,
  "includedModuleKeys" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "sortOrder" INT NOT NULL DEFAULT 10,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_billing_plan_region_code_active ON "BillingPlanPolicy" ("countryCode", "planCode")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "BillingAddonPolicy" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "countryCode" VARCHAR(2) NOT NULL,
  "currencyCode" VARCHAR(3) NOT NULL,
  "moduleKey" VARCHAR(32) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "monthlyFee" NUMERIC(12, 2) NOT NULL,
  "perOrderFee" NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_billing_addon_region_module_active ON "BillingAddonPolicy" ("countryCode", "moduleKey")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "BillingDiscountPolicy" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "countryCode" VARCHAR(2) NOT NULL,
  "currencyCode" VARCHAR(3) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "halfYearlyDiscountPercent" NUMERIC(5, 2) NOT NULL,
  "yearlyDiscountPercent" NUMERIC(5, 2) NOT NULL,
  "launchPromoPercent" NUMERIC(5, 2) NOT NULL,
  "launchPromoMonths" INT NOT NULL,
  "referralBonusPercent" NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_billing_discount_region_active ON "BillingDiscountPolicy" ("countryCode")
WHERE
  "deletedAt" IS NULL
  AND "isActive" = TRUE;


CREATE TABLE IF NOT EXISTS "RegionalPaymentGatewayPolicy" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "countryCode" VARCHAR(2) NOT NULL,
  "currencyCode" VARCHAR(3) NOT NULL,
  "gatewayCode" VARCHAR(32) NOT NULL,
  "displayName" VARCHAR(80) NOT NULL,
  "supportedMethods" TEXT NOT NULL,
  "supportsAutoDebit" BOOLEAN NOT NULL DEFAULT TRUE,
  "supportsPayouts" BOOLEAN NOT NULL DEFAULT TRUE,
  "isDefaultForRegion" BOOLEAN NOT NULL DEFAULT FALSE,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "sortOrder" INT NOT NULL DEFAULT 10,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_gateway_region_code_active ON "RegionalPaymentGatewayPolicy" ("countryCode", "gatewayCode")
WHERE
  "deletedAt" IS NULL;


-- 6. LOCKED BRAND SUBSCRIPTIONS, ADD-ONS, SAVED CARDS & CUSTOMER DISCOUNT PRESETS (ZERO JSONB)
CREATE TABLE IF NOT EXISTS "BrandSubscription" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL REFERENCES "Brand" ("id") ON DELETE CASCADE,
  "planId" UUID NOT NULL REFERENCES "BillingPlanPolicy" ("id") ON DELETE RESTRICT,
  "planCode" VARCHAR(48) NOT NULL,
  "countryCode" VARCHAR(2) NOT NULL,
  "currencyCode" VARCHAR(3) NOT NULL,
  "brandType" "BrandType" NOT NULL,
  "billingCycle" "BillingCycle" NOT NULL,
  "lockedMonthlyBaseFee" NUMERIC(12, 2) NOT NULL,
  "lockedCommissionRatePercent" NUMERIC(5, 2) NOT NULL,
  "lockedFreeTurnoverShieldAmount" NUMERIC(12, 2) NOT NULL,
  "settledTurnoverUsed" NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  "lockedDiscountPercent" NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  "promoEndsAt" TIMESTAMPTZ,
  "commitmentEndsAt" TIMESTAMPTZ NOT NULL,
  "subscriptionStatus" "BrandSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "noticeEffectiveAt" TIMESTAMPTZ,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_brand_subscription_active ON "BrandSubscription" ("brandId")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "BrandSubscriptionAddon" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "subscriptionId" UUID NOT NULL REFERENCES "BrandSubscription" ("id") ON DELETE CASCADE,
  "moduleKey" VARCHAR(32) NOT NULL,
  "lockedMonthlyFee" NUMERIC(12, 2) NOT NULL,
  "lockedPerOrderFee" NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_addon_active ON "BrandSubscriptionAddon" ("subscriptionId", "moduleKey")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "BrandPaymentCard" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL REFERENCES "Brand" ("id") ON DELETE CASCADE,
  "gatewayCode" VARCHAR(32) NOT NULL,
  "gatewayCustomerId" VARCHAR(128) NOT NULL,
  "paymentMethodToken" VARCHAR(128) NOT NULL,
  "cardFingerprint" VARCHAR(128),
  "cardBrand" VARCHAR(32) NOT NULL,
  "last4" VARCHAR(4) NOT NULL,
  "expiryMonth" INT NOT NULL,
  "expiryYear" INT NOT NULL,
  "holderName" VARCHAR(120) NOT NULL,
  "billingPostcode" VARCHAR(20),
  "billingCountryCode" VARCHAR(2) NOT NULL,
  "isPrimary" BOOLEAN NOT NULL DEFAULT FALSE,
  "status" VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  "lastChargedAt" TIMESTAMPTZ,
  "lastFailureCode" VARCHAR(64),
  "consecutiveFailures" INT NOT NULL DEFAULT 0,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_brand_primary_card_active ON "BrandPaymentCard" ("brandId")
WHERE
  "isPrimary" = TRUE
  AND "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "BrandDiscountPreset" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL REFERENCES "Brand" ("id") ON DELETE CASCADE,
  "branchId" UUID REFERENCES "BrandBranch" ("id") ON DELETE CASCADE,
  "label" VARCHAR(80) NOT NULL,
  "discountType" "DiscountType" NOT NULL,
  "discountValue" NUMERIC(10, 2) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "sortOrder" INT NOT NULL DEFAULT 10,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE INDEX IF NOT EXISTS idx_brand_discount_preset_active ON "BrandDiscountPreset" ("brandId", "sortOrder")
WHERE
  "deletedAt" IS NULL;


-- 7. REGIONAL LEGAL AGREEMENTS, MULTI-INCIDENT RISK HOLDS & COMPLIANCE AUDIT LOG
CREATE TABLE IF NOT EXISTS "RegionalLegalAgreement" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "countryCode" VARCHAR(2) NOT NULL,
  "agreementType" "LegalAgreementType" NOT NULL,
  "version" VARCHAR(32) NOT NULL,
  "locale" VARCHAR(10) NOT NULL,
  "title" TEXT NOT NULL,
  "summaryOfChanges" TEXT,
  "contentMarkdown" TEXT NOT NULL,
  "contentSha256" VARCHAR(64) NOT NULL,
  "governingLawJurisdiction" TEXT NOT NULL,
  "disputeResolutionVenue" TEXT NOT NULL,
  "feeChangeNoticeDays" INT NOT NULL,
  "deactivationNoticeDays" INT NOT NULL,
  "payoutHoldMaxDays" INT NOT NULL,
  "requiresExplicitScrollToBottom" BOOLEAN NOT NULL DEFAULT FALSE,
  "effectiveFrom" TIMESTAMPTZ NOT NULL,
  "supersededAt" TIMESTAMPTZ,
  "publishedByUserId" UUID NOT NULL REFERENCES "User" ("id") ON DELETE RESTRICT,
  "approvedByLegalUserId" UUID REFERENCES "User" ("id") ON DELETE SET NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_legal_agreement_country_type_ver ON "RegionalLegalAgreement" (
  "countryCode",
  "agreementType",
  "version",
  "locale"
)
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "BrandRiskHold" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL REFERENCES "Brand" ("id") ON DELETE CASCADE,
  "caseReference" VARCHAR(32) UNIQUE NOT NULL,
  "caseCategory" "RiskHoldCategory" NOT NULL,
  "severity" "RiskHoldSeverity" NOT NULL,
  "holdScope" "RiskHoldScope" NOT NULL,
  "status" "RiskHoldStatus" NOT NULL DEFAULT 'ACTIVE_HOLD',
  "title" VARCHAR(140) NOT NULL,
  "merchantVisibleReason" TEXT NOT NULL,
  "internalInvestigationNotes" TEXT,
  "heldAmountAtStart" NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  "currencyCode" VARCHAR(3) NOT NULL,
  "holdStartedAt" TIMESTAMPTZ NOT NULL,
  "holdExpiresAt" TIMESTAMPTZ NOT NULL,
  "nextReviewAt" TIMESTAMPTZ,
  "placedByUserId" UUID NOT NULL REFERENCES "User" ("id") ON DELETE RESTRICT,
  "assignedComplianceUserId" UUID REFERENCES "User" ("id") ON DELETE SET NULL,
  "resolvedAt" TIMESTAMPTZ,
  "resolvedByUserId" UUID REFERENCES "User" ("id") ON DELETE SET NULL,
  "resolutionOutcome" TEXT,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE INDEX IF NOT EXISTS idx_brand_risk_hold_active ON "BrandRiskHold" ("brandId", "status")
WHERE
  "deletedAt" IS NULL;


-- Strictly immutable append-only compliance & legal audit log (zero updatedAt/deletedAt)
CREATE TABLE IF NOT EXISTS "BillingComplianceAuditLog" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL REFERENCES "Brand" ("id") ON DELETE CASCADE,
  "subscriptionId" UUID REFERENCES "BrandSubscription" ("id") ON DELETE SET NULL,
  "agreementId" UUID REFERENCES "RegionalLegalAgreement" ("id") ON DELETE SET NULL,
  "riskHoldId" UUID REFERENCES "BrandRiskHold" ("id") ON DELETE SET NULL,
  "eventType" VARCHAR(48) NOT NULL,
  "agreementVersion" VARCHAR(32),
  "agreementSha256" VARCHAR(64),
  "noticeDaysApplied" INT,
  "noticeEffectiveAt" TIMESTAMPTZ,
  "actorId" UUID NOT NULL,
  "actorSource" VARCHAR(32) NOT NULL,
  "actorIp" VARCHAR(64),
  "actorUserAgent" VARCHAR(255),
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE INDEX IF NOT EXISTS idx_billing_compliance_log_brand ON "BillingComplianceAuditLog" ("brandId", "createdAt" DESC);


-- 8. DYNAMIC PLATFORM STAFF PBAC ROLES & PERMISSIONS (ADD / UPDATE / DELETE)
CREATE TABLE IF NOT EXISTS "PlatformStaffRole" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "name" VARCHAR(64) NOT NULL,
  "description" TEXT,
  "isSystemRole" BOOLEAN NOT NULL DEFAULT FALSE,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_staff_role_name_active ON "PlatformStaffRole" ("name")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "PlatformStaffRolePermission" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "platformStaffRoleId" UUID NOT NULL REFERENCES "PlatformStaffRole" ("id") ON DELETE CASCADE,
  "permission" VARCHAR(96) NOT NULL,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_staff_role_perm_active ON "PlatformStaffRolePermission" ("platformStaffRoleId", "permission")
WHERE
  "deletedAt" IS NULL;


ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "platformStaffRoleId" UUID REFERENCES "PlatformStaffRole" ("id") ON DELETE RESTRICT;
