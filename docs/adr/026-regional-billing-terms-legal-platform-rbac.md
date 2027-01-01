# ADR-026: Regional Billing Plans, Hybrid Module Add-Ons, Prepaid Term Lock, Legal Agreements, Platform Policy RBAC & Brand Onboarding UI Overhaul

- **Status:** In Progress
- **Date:** 2026-12-28
- **Packages:** `@foodapp/db`, `@foodapp/backend`, `@foodapp/frontend`

---

## 1. Problem Statement & Architectural Goal

1. **Loose Multi-Region Commercial & Legal Foundation:**
   - Currently, `BrandTable` stores a mutable `platformFeeRate` (`15.00%` fallback in `BillingLookupAdapter`), lacks an explicit `BrandType` enum (relying on `kitchenType` + `isMultiBranchEnterprise`), contains an unused `PaymentConfigTable` stub, and includes unimplemented `diningTableId` columns on `OrderTable`.
   - `DefaultAllowAllEntitlementAdapter` in `iam` unconditionally grants all 19 tenant permissions regardless of brand nature (`HOME_KITCHEN`, `CLOUD_KITCHEN`, `SINGLE_BRANCH`, `MULTI_BRANCH`), and `PLATFORM_ADMIN_PERMISSIONS` is a static list shared by every platform user.
   - Brand registration (`POST /api/brands/register`) lacks 2-step OTP contact verification, regional legal agreements (`governingLawJurisdiction`, statutory notice periods, SHA-256 content integrity), free settled-turnover shield anti-gaming deduplication, and multi-incident risk hold tracking (distinguishing `PLATFORM_LOOPHOLE_ABUSE` from `MALICIOUS_FRAUD`).
2. **Frontend Onboarding Experience:**
   - `apps/frontend/src/routes/register-brand.tsx` is a monolithic single-column form lacking progressive disclosure (`CollapsiblePanelCard`), live regional plan/shield/discount breakdowns, regional payment gateway selection, inline 2-step OTP verification, and explicit statutory notice disclosures.
3. **Architectural Goal:**
   - Establish a zero-`JSONB`, join-lean PostgreSQL schema (`packages/db/migrations/020_regional_billing_legal_platform_rbac.sql`), strict Onion-architecture event-sourced domain aggregates (`BrandAggregate`, `BranchAggregate`, `BrandSubscriptionAggregate`, `BrandRiskHoldAggregate`, `RegionalLegalAgreementAggregate`, `PlatformRoleAggregate`, `FinancialLedgerAggregate`), uniform 3-segment `<domain>:<resource>:<action>` PBAC registries, OTP-verified `brand-onboarding` choreography, and a decomposed `CollapsiblePanelCard` + sticky live summary onboarding UI in `@foodapp/frontend`.

---

## 2. Architectural Decisions (Step 1 Q&A Record)

### Q1. `BrandType` Taxonomy, Module Gating & Uniform 3-Segment PBAC Registry

- **Decision:**
  1. **Canonical Naming & Scope Cleanup:** Standardize strictly on **`BrandType`** (`'SINGLE_BRANCH' | 'MULTI_BRANCH' | 'CLOUD_KITCHEN' | 'HOME_KITCHEN'`), **`brand`**, **`policy`**, and **`brand-onboarding`** (renaming `BrandProvisioned` -> `BrandOnboarded` and `tenant-bootstrap-strategy.ts` -> `brand-bootstrap-policy.ts`; zero `tenant`, `governance`, or `brand-provision` naming). Remove unused `diningTableId` from `OrderTable` and mark `LOYALTY`, `RESERVATIONS`, `INVENTORY`, and `PROMOTIONS` (promo code CRUD) as `TODO(v2)` commercial add-on modules.
  2. **`BrandType -> FeatureModuleKey` Lookup (Simple Array Mapping):**
     - `HOME_KITCHEN` -> `['ORDERS_ONLINE', 'CATALOG', 'BRAND_CORE', 'HOME_PICKUP', 'LEDGER']`
     - `CLOUD_KITCHEN` -> `['ORDERS_ONLINE', 'CATALOG', 'BRAND_CORE', 'TEAM_POS', 'LEDGER']`
     - `SINGLE_BRANCH` -> `['ORDERS_ONLINE', 'ORDERS_DINE_IN', 'CATALOG', 'BRAND_CORE', 'TEAM_POS', 'LEDGER']`
     - `MULTI_BRANCH` -> `['ORDERS_ONLINE', 'ORDERS_DINE_IN', 'CATALOG', 'BRAND_CORE', 'TEAM_POS', 'LEDGER', 'MULTI_BRANCH']`
     - Inactive modules are hidden in UI (`hasModule`), blocked at API (`403 MODULE_NOT_ENABLED`), and excluded from assignable PBAC permissions.
  3. **Uniform Kebab-Case 3-Segment `<domain>:<resource>:<action>` Registry (`BRAND_PERMISSION_REGISTRY`):**
     - Decomposes coarse `*:manage` supersets into granular actions across 4 risk tiers (`STANDARD`, `OPERATIONAL`, `FINANCIAL`, `ADMINISTRATIVE`), including `brand:branch:read/update/relocate/deactivate` + `brand:branch:create` (`MULTI_BRANCH`), `brand:pickup-whitelist:read/review` (`HOME_PICKUP`), `orders:dine-in:place` (`ORDERS_DINE_IN`), `ledger:saved-card:read/manage`, `pos:terminal:read/pair/unpair/force-unpair/revoke`, and silent per-brand recovery keypairs (`pos:recovery:import`, `pos:recovery:rotate-key`).
     - **`pos:terminal:force-unpair` & Offline Encryption:** Exports stranded IndexedDB orders encrypted offline via the brand's cached `recoveryPublicKey` + AES-256-GCM + SHA-256 integrity hash before break-glass unpairing with explicit consent and audit reason.

### Q2A & Q2B. Platform Subscription Discounts, Regional Billing Plans, Add-Ons & Customer Discount Opt-In

- **Decision:**
  1. **Decoupled `BillingDiscountPolicy` (Option A — Best-Discount-Wins):** Scoped by `(countryCode, currencyCode)` (`GB/GBP`, `PK/PKR`, `US/USD`, `CA/CAD`, `AU/AUD`, zero FX) defining `halfYearlyDiscountPercent`, `yearlyDiscountPercent`, `launchPromoPercent` (e.g., `50%`), `launchPromoMonths` (dynamically tunable `6 -> 3 -> 1` months by platform staff without touching existing locked brands), and `referralBonusPercent`. Prevents double-stacking promos with prepaid discounts.
  2. **Zero-`JSONB` Normalized Subscription Lock (`BrandSubscription` + `BrandSubscriptionAddon`):**
     - `BillingPlanPolicy` stores regional plans per `(countryCode, currencyCode, brandType)` (`SINGLE_BRANCH` primary focus, `CLOUD_KITCHEN`, `HOME_KITCHEN`, plus open brand choice between `MULTI_BRANCH` Standard and `CUSTOM_QUOTE`—zero hardcoded branch caps) with `monthlyBaseFee`, `commissionRatePercent`, `freeTurnoverShieldAmount` (100% DB-driven, never hardcoded), and `includedModuleKeys`.
     - `BillingAddonPolicy` supports `monthlyFee = 0.00` (free self-service toggle) or chargeable local rates (`TODO(v2)` for `LOYALTY` / `RESERVATIONS` / `INVENTORY` / `PROMOTIONS`).
     - `BrandSubscription` + `BrandSubscriptionAddon` freeze all rates, `promoEndsAt`, `commitmentEndsAt`, and `subscriptionStatus` (`ACTIVE` | `PENDING_CUSTOM_QUOTE` | `NOTICE_PERIOD` | `FRAUD_HOLD` | `SUSPENDED`) in strongly typed SQL columns (`TODO(v2)` for mid-cycle plan upgrades).
  3. **Brand-Controlled Customer Floor Discounts (`Brand.enableCustomerDiscounts` + `BrandDiscountPreset`):**
     - Opt-in boolean on `Brand` (defaulting `false` at registration so conservative restaurants have zero discount clutter; toggleable anytime in POS settings). When enabled, seeds customizable `BrandDiscountPreset` rows (`Staff Meal 50%`, `Regular Guest 10%`, `Peak Wait Apology 15%`, `Manager Courtesy 5.00`) bounded by `PricingPolicy` caps.
  4. **Free-Shield Anti-Gaming Deduplication:** Checks normalized `(countryCode, postcodeSector, streetAddress)` and `payoutAccountId` at onboarding; duplicates receive `lockedFreeTurnoverShieldAmount = '0.00'` and log `FREE_SHIELD_DEDUPLICATED` in `BillingComplianceAuditLog` without blocking signup.
### Q3. Legal Agreements, Multi-Gateway Saved Cards, Risk Holds, OTP Onboarding & Platform Staff PBAC

- **Decision:**
  1. **Drop Dead `PaymentConfigTable` Stub + Add `RegionalPaymentGatewayPolicy` & `BrandPaymentCard`:**
     - Platform billing staff manage regional gateways (`STRIPE`, `PAYFAST`, `SAFEPAY`, `JAZZCASH_EASYPAISA`, `ADYEN`, `GOCARDLESS`, `MANUAL_BANK_TRANSFER`) in `RegionalPaymentGatewayPolicy`.
     - Brands select `selectedGatewayCode` at onboarding (stored on `BrandTable` alongside `payoutAccountId` for central platform customer-payment escrow & net payouts) and optionally save tokenized B2B subscription cards in `BrandPaymentCard` (zero raw PANs; optional at signup when `dueToday === 0`).
  2. **Dev-Safe 2-Step OTP Brand Onboarding:** `POST /api/brands/register/request-otp` -> `POST /api/brands/register` using `IamCryptoAdapter` salted SHA-256 OTP in Redis (`EX: 600`, max 3 attempts, `devOtpPreview` returned only when `env.isDevDebug` is true), orchestrating `BrandRegistered` -> `BrandOnboarded` across `brand`, `billing`, `iam`, and `catalog` via `BrandOnboardingSaga` with reverse-order hard-delete compensation.
  3. **Versioned Legal Agreements & Multi-Incident Risk Holds:**
     - `RegionalLegalAgreement` stores `countryCode`, `agreementType`, `version`, `locale`, `contentMarkdown`, `contentSha256`, `governingLawJurisdiction`, `disputeResolutionVenue`, `feeChangeNoticeDays`, `deactivationNoticeDays`, `payoutHoldMaxDays`, and `requiresExplicitScrollToBottom`.
     - `BrandRiskHold` tracks multi-incident holds (`MALICIOUS_FRAUD`, `COMPLIANCE_KYC_TAX`, `PLATFORM_LOOPHOLE_ABUSE`, `CHARGEBACK_SPIKE`, `UNPAID_SUBSCRIPTION_ARREARS`), while `BrandTable.isPayoutHeld` provides an O(1) payout guard without extra joins.
     - `BillingComplianceAuditLog` records an immutable append-only trail of every agreement acceptance, term lock, free-shield deduplication, notice period, and risk hold.
  4. **Dynamic Platform Staff PBAC (`PlatformRole` & `PlatformRolePermission`):**
     - Supports full `add`, `update`, and `delete` of custom platform roles + 37 3-segment `platform:<resource>:<action>` permissions, seeded with `PLATFORM_SUPER_ADMIN`, `PLATFORM_BILLING_FINANCE`, `PLATFORM_COMPLIANCE_LEGAL`, and `PLATFORM_SUPPORT_OPS`.

### Q4. `/register-brand` UI/UX Overhaul & Sticky Live Billing Summary

- **Decision:**
  - Decompose `apps/frontend/src/routes/register-brand.tsx` into `apps/frontend/src/features/brand-onboarding/{api,components,domain}` using a 2-column responsive layout (`lg:grid-cols-[1fr_340px]`):
    - **Left Column:** 6 structured `CollapsiblePanelCard` sections (1. Brand Identity & `BrandType`, 2. Region/Currency & Tax Registration, 3. Initial Branch/Kitchen Location & Fulfillment, 4. Regional Billing Plan, Cycle, Add-Ons, Customer Discounts & Gateway, 5. Owner Account & Inline 2-Step OTP Verification with `SixDigitOtpInput`, 6. Regional Legal Agreements & Mandatory Notice Disclosure).
    - **Right Column (Sticky Desktop Rail + Mobile Bottom Bar):** Real-time Registration & Billing Summary showing `BrandType`, active modules, `countryCode / currencyCode`, chosen plan tier, active launch promo or prepaid discount (`Best-Discount-Wins`), locked `commitmentEndsAt`, live DB-driven `freeTurnoverShieldAmount`, gateway, and exact `Due Today / Monthly Post-Promo` breakdown via `Intl.NumberFormat`.

---

## 3. Compile-First Implementation Plan

### Layer 1 — Database Schema, Codegen & Seeds (`@foodapp/db`)

- Add `packages/db/migrations/020_regional_billing_legal_platform_rbac.sql` (drop `PaymentConfig` & `Order.diningTableId`; add `BrandType` enum and `Brand` tax/legal/gateway/recovery/payout-hold columns; create `BillingPlanPolicy`, `BillingAddonPolicy`, `BillingDiscountPolicy`, `RegionalPaymentGatewayPolicy`, `BrandSubscription`, `BrandSubscriptionAddon`, `BrandPaymentCard`, `BrandDiscountPreset`, `RegionalLegalAgreement`, `BrandRiskHold`, `BillingComplianceAuditLog`, `PlatformRole`, `PlatformRolePermission`, and `User.platformRoleId`).
- Update `packages/db/src/types/{domain-enums.ts,entities.ts,permissions.ts}` with `BrandType`, `FeatureModuleKey`, `BRAND_TYPE_MODULES`, uniform 3-segment `BRAND_PERMISSION_REGISTRY` & `PLATFORM_PERMISSION_REGISTRY`, and `TODO(v2)` module markers.
- Update `packages/db/seeds/*` (`01_identity.sql`, `02_catalog_brands.sql`, `03_catalog_branches.sql`, `04_pbac_roles_staff.sql`, `05_catalog_menus.sql`, plus regional billing/gateway/legal seeds) and run `pn db:reset` + `pnpm --filter @foodapp/db db:bundle`.

### Layer 2 — Backend Core, Brand, Billing, IAM & Catalog (`@foodapp/backend`)

- **Core (`src/core/`):** Re-export `BrandType`, `FeatureModuleKey`, `BRAND_TYPE_MODULES`, and new permission registries in `shared-types.ts`; add `activeModules` + `AuthPolicy.moduleEnabled(...)` (`403 MODULE_NOT_ENABLED`) in `authorization.ts` & `auth-guards.ts`.
- **Brand (`src/brand/`):** Rename `tenant-bootstrap-strategy.ts` -> `brand-bootstrap-policy.ts` and `BrandProvisioned` -> `BrandOnboarded`; add `POST /api/brands/register/request-otp` + OTP-verified `POST /api/brands/register`; add `relocate` and `deactivate` transitions on `BranchAggregate`; remove `PaymentConfigTable` references.
- **Billing (`src/billing/`):** Implement `BrandSubscriptionAggregate`, `BrandRiskHoldAggregate`, `RegionalLegalAgreementAggregate`, and update `FinancialLedgerAggregate` (free-turnover shield deduction + `isPayoutHeld` guard); add public regional options query (`GET /api/billing/regional-options`), brand subscription/cards endpoints (`/api/billing/subscription`, `/api/billing/cards`), and PBAC-guarded platform billing/legal/risk-hold routes (`/api/admin/billing/*`, `/api/admin/legal-agreements`, `/api/admin/risk-holds`).
- **IAM & Catalog (`src/iam/`, `src/catalog/`, `src/orders/`):** Implement `PlatformRoleAggregate` + platform role CRUD (`/api/admin/roles`), `BillingBrandEntitlementAdapter` (replacing `DefaultAllowAllEntitlementAdapter`), `BrandDiscountPreset` management on `PricingPolicyAggregate`, and remove `diningTableId` from `orders`; verify with `pn fixed`, `tsc --noEmit`, `test:unit`, `test:coverage`, `test:smoke`, and `openapi:export`.

### Layer 3 — Frontend OpenAPI Sync & `/register-brand` Overhaul (`@foodapp/frontend`)

- Run `pnpm --filter frontend api:generate` and update `src/api/types.ts`, `src/lib/auth-store.ts`, `src/lib/permissions.ts` (`RequireModule` / `hasModule`), and `src/lib/api-routes.ts`.
- Implement `src/features/brand-onboarding/{api,components,domain}` and overhaul `src/routes/register-brand.tsx` with the 6 `CollapsiblePanelCard` sections, inline 2-step OTP verification (`SixDigitOtpInput`), regional legal agreement viewer, and sticky live billing summary rail; verify with `pnpm --filter frontend fixed` and `pnpm --filter frontend build`.
## 4. Verification & Post-Task Completion Gate

- **Database & Backend:** `pn db:reset`, `pnpm --filter @foodapp/db exec tsc --noEmit`, `pnpm --filter @foodapp/backend fixed`, `pnpm --filter @foodapp/backend exec tsc --noEmit`, `pnpm --filter @foodapp/backend test:unit`, `pnpm --filter @foodapp/backend test:coverage`, `pnpm --filter @foodapp/backend test:smoke`, `pnpm --filter @foodapp/backend openapi:export`.
- **Frontend:** `pnpm --filter frontend api:generate`, `pnpm --filter frontend fixed`, `pnpm --filter frontend build`.
- **Session Minutes & Docs Sync:** Update `docs/README.md`, `docs/data-dictionary.md`, and mark ADR-026 `Implemented & Verified` upon final sign-off.

---

## 5. Session Minutes

- **2026-12-28 — Step 1 Architectural Q&A, Critiques & Decisions:**
  - **1. Brand Registration & Billing Coupling (`TODO(v2)` for Upgrades):**
    - _User Commentary:_ Emphasized that billing plans and brand registration are tightly coupled at sign-up, and while brands will upgrade plans as they expand, plan upgrades must be deferred and marked `TODO(v2)` rather than built in v1.
  - **2. `BrandType` Taxonomy, Simple Module Lookup (No Set Over-Engineering) & V1 Scope Hygiene:**
    - _User Commentary:_ Chose **`BrandType`** (`SINGLE_BRANCH` | `MULTI_BRANCH` | `CLOUD_KITCHEN` | `HOME_KITCHEN`) in code (`brand`, `policy`, `brand-onboarding` terminology; banning `tenant`, `governance`, and `brand-provision`), clarified that `SINGLE_BRANCH` vs. `CLOUD_KITCHEN` permissions differ because cloud kitchens operate 100% online without dine-in floor service, asked to strip unimplemented `diningTableId` stubs in v1, and confirmed that set algebra was only a mental visualization model—implementing a clean `BrandType -> FeatureModuleKey` array lookup instead.
    - _User Commentary on Add-On Modules vs. Permissions:_ Clarified that add-on modules (`LOYALTY`, `RESERVATIONS`, `INVENTORY`, `PROMOTIONS` marked `TODO(v2)`) gate entire modules (hidden in UI and blocked at API level when inactive), while fine-grained permissions govern actions inside active modules (`SINGLE_BRANCH` can hold `catalog:price:approve` when employing dedicated staff). Rejected global platform mutations to `BrandType` permission profiles and rejected per-brand manual permission exception overrides (`A3`).
  - **3. Uniform Kebab-Case 3-Segment `<domain>:<resource>:<action>` PBAC & Offline Recovery Security:**
    - _User Commentary:_ Standardized all permission keys on kebab-case 3-segment `<domain>:<resource>:<action>`, refined `home-whitelist` -> `brand:pickup-whitelist:read/review` to avoid `home` coupling and `whitelist` ambiguity, expanded branch lifecycle permissions (`brand:branch:read/update/relocate/deactivate/create`), confirmed KDS queue needs no separate permission, and added `pos:terminal:unpair` vs. `pos:terminal:force-unpair` (requiring encrypted offline export via silent per-brand asymmetric keypairs + SHA-256 integrity hash in production before break-glass unpairing, plus `pos:recovery:import` and 1-click `pos:recovery:rotate-key` without asking restaurant owners to copy-paste raw keys).
  - **4. Separation of B2B Platform Subscription Discounts vs. Brand Customer Order Discounts:**
    - _User Commentary:_ Split subscription discounts (`BillingDiscountPolicy`, `Best-Discount-Wins`, zero hardcoded rates—especially `freeTurnoverShieldAmount`, which must be 100% DB-driven and visible on `/register-brand`) from customer floor discounts (`Brand.enableCustomerDiscounts` opt-in toggle + customizable `BrandDiscountPreset` rows, defaulting off so conservative restaurants have zero unwanted discount clutter).
  - **5. Zero-`JSONB`, Join-Lean Relational Schema & Loose-Implementation Cleanup:**
    - _User Commentary:_ Rejected `JSONB` snapshots in favor of strongly typed relational tables (`BrandSubscription`, `BrandSubscriptionAddon`, `BrandPaymentCard`, `BrandDiscountPreset`), dropped dead `PaymentConfigTable` and redundant `BrandActiveModule` / `BrandSubscriptionHistory` tables to eliminate unnecessary joins, clarified that the platform collects customer payments centrally (`CENTRAL_ESCROW`) while `BrandPaymentCard` stores tokenized B2B subscription cards, and added platform-managed `RegionalPaymentGatewayPolicy` selectable during `/register-brand`.
  - **6. 2-Step OTP Onboarding, `BrandRiskHold` (Loophole Abuse vs. Fraud) & `RegionalLegalAgreement`:**
    - _User Commentary:_ Required 2-step OTP verification during brand registration (`devOtpPreview` helper in dev/debug), separated multi-incident `BrandRiskHold` (`PLATFORM_LOOPHOLE_ABUSE` vs. `MALICIOUS_FRAUD`) from `BrandTable`, enriched `RegionalLegalAgreement` (`locale`, `governingLawJurisdiction`, `disputeResolutionVenue`, `contentSha256`, statutory notice periods, `requiresExplicitScrollToBottom`), and established dynamic `PlatformRole` / `PlatformRolePermission` PBAC (`add`/`update`/`delete`).
  - **7. `/register-brand` UI/UX Overhaul & Backlog Tracking:**
    - _User Commentary:_ Selected the 6-card `CollapsiblePanelCard` layout with inline 2-step OTP verification and desktop sticky / mobile bottom live billing summary (`Option A`), deferred Domain Aggregate refinement until end of Q&A, deferred Admin/Brand billing dashboard UIs to dedicated follow-up UI ADRs (`TODO`), and logged a `TODO` to revise the existing `catalog` module's menu-by-brand handling.
