# FoodApp (`fapp`) — Copy-Paste Task-to-ADR Execution Prompts

> **Rule Applied**: Never guess — verify via code.  
> **Catalog Task Status (Code-Verified)**: **PARTIALLY DONE (Cannot be marked 100% done until verified against remaining catalog files).**  
> Based on the inspected codebase:
> - **Confirmed Done**: `Category`, `MenuItem`, `ItemModifier`, `BranchMenuOverride`, `MenuSnapshot`, and `CatalogBranchProjection` exist in `@foodapp/db` (`deletedAt`/`deletedBy` columns already exist); `CreateMenuItemHandler`, `UpdateMenuItemPriceHandler`, `BranchCatalogSyncSaga`, and Redis `MenuSnapshot` compilation exist in `@foodapp/backend`; and basic item creation on `categories[0]` exists in `apps/frontend/src/routes/pos/_authenticated/catalog.tsx`.
> - **Not Yet Verified / Missing in Code**:
>   1. `apps/backend/src/catalog/` full file listing was not attached in this session to confirm whether `UpdateCategoryHandler`, `DeleteCategoryHandler`, `UpdateMenuItemHandler`, `DeleteMenuItemHandler`, `nutritionInfo`, and profanity/18+ moderation exist.
>   2. `apps/frontend/src/routes/pos/_authenticated/catalog.tsx` was verified as **incomplete** (only creates items under `categories[0]`, lacks category CRUD, item edit/soft-delete, modifier group UI, nutrition/allergen editor, and per-item VAT override).
>   3. `CatalogTemplatePack` / `CatalogTemplateItem` and the on-the-fly `pnpm db:seed-templates` seeder utility are **not yet built**.

---

## How to Use This File

1. Copy **one** fenced `text` prompt block at a time and paste it into a new chat session to start **Step 1 (Architectural Q&A)** for that ADR.
2. When starting a Catalog ADR, attach `apps/backend/src/catalog/` and `packages/db/src/` first so the agent audits the exact lines before writing an ADR.
3. No ADR numbers are pre-assigned; assign your repository's next ADR number when saving each completed ADR under `docs/adr/`.

---

## 1. Database & Seeding Foundation (`@foodapp/db`)

### Prompt A — Regional Billing Plans, Add-Ons, Prepaid Term Lock & Legal T&Cs Schema

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/db:
"Regional Billing Plans, Add-Ons, Prepaid Term Lock & Legal T&Cs Schema".

Context & Locked Business Rules:
- Multi-region support (GB/GBP, PK/PKR, US/USD, CA/CAD, AU/AUD) where each region has its own independent, fixed local pricing and free settled-turnover shield (zero cross-currency FX conversion).
- Primary focus on Single-Branch Restaurants, plus open brand selection between Standard Multi-Branch Plan and Custom Quote (no hardcoded 1-5 or 10+ branch limits).
- Promotional subscriptions (e.g., 50% off for 3-6 months) and discounted Half-Yearly / Yearly prepaid plans must snapshot the active plan onto the Brand at checkout and remain 100% locked and untouched until commitmentEndsAt expires.
- Zero-loophole legal compliance: region-specific versioned T&Cs (TOC), SLAs, and mandatory notice periods (for fee changes, fraud holds, and deactivation) presented at sign-up and tracked with termsAcceptedVersion, termsAcceptedAt, and acceptedIp.
- Free-cap anti-gaming deduplication via verified street address + postcode + payout/gateway account ID.
- Tables & columns needed: PlatformBillingPlan, PlatformBillingAddon, PlatformTermsDocument, BillingComplianceAuditLog, plus Brand columns (isVatRegistered, referralPartnerCode, billingPlanSnapshot, commitmentEndsAt, fraudHoldStartedAt, termsAcceptedVersion, termsAcceptedAt, acceptedIp).

Please inspect our current @foodapp/db schema/migrations first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt B — Starter Catalog Template Schema & On-the-Fly Pre-Prod Seeder Utility

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/db and @foodapp/backend:
"Starter Catalog Template Schema & On-the-Fly Pre-Prod Seeder Utility".

Context & Locked Business Rules:
- Build CatalogTemplatePack and CatalogTemplateItem tables (plus MenuItem.nutritionInfo JSONB if not already present in packages/db/src).
- Build a standalone CLI utility (pnpm db:seed-templates) and a PLATFORM_STAFF-gated admin trigger to populate and update starter menu packs (5 categories / 10 sample items with platform images, nutrition, allergens, and regional tax defaults for UK and Pakistan) on the fly before production without touching structural migrations.
- Support 1-click cloning of a chosen regional starter pack into a newly registered Brand/BrandBranch during onboarding.

Please verify packages/db/src and apps/backend/src/catalog/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

---

## 2. Backend Domain, Compliance & Billing Engine (`@foodapp/backend`)

### Prompt C — Catalog Gap Audit, Full CRUD, VAT/Nutrition Rules & Profanity/18+ Content Guard

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Catalog Full CRUD, VAT/Nutrition Rules & Profanity/18+ Content Guard".

Context & Code-Verification Rule:
- Never guess what is already implemented in apps/backend/src/catalog/. First audit every handler, aggregate, domain event, and route in apps/backend/src/catalog/ and packages/db/src/.
- We already know CreateMenuItemHandler, UpdateMenuItemPriceHandler, BranchCatalogSyncSaga, and deletedAt/deletedBy columns exist, while frontend catalog.tsx lacks category management and item edit/soft-delete.
- Verify and specify any missing backend pieces: Category & MenuItem full update and soft-delete handlers, nutritionInfo JSONB validation, Brand.isVatRegistered toggle (default false under UK £90k threshold) affecting VAT calculation, and server-side profanity / 18+ content moderation across brand, category, and menu item mutations.

I will attach apps/backend/src/catalog/ and packages/db/src/. Please inspect them first and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt D — Permission-Gated Regional Billing Governance, 5-Step Fraud Due-Process & Prepaid Term Lock

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Permission-Gated Regional Billing Governance, 5-Step Fraud Due-Process & Prepaid Term Lock".

Context & Locked Business Rules:
- Gate all regional billing plan edits, versioned T&Cs (TOC), SLAs, and notice periods behind explicit PLATFORM_STAFF permissions (platform:billing-plans:manage, platform:legal-docs:manage, platform:compliance:review, platform:compliance:approve).
- Never immediately terminate or forfeit a paid restaurant account. Enforce a strict 5-step procedural state machine with immutable audit logging in BillingComplianceAuditLog:
  1. RISK_FLAGGED (automated risk signal; zero service disruption)
  2. NOTICE_ISSUED (written notice + mandatory 7-14 day cure/evidence window)
  3. PAYOUT_HOLD_REVIEW (escrow payout hold if unresolved/high-risk; pause commitmentEndsAt prepaid clock day-for-day)
  4. APPEAL_UNDER_REVIEW (merchant evidence submission + 4-eyes second PLATFORM_STAFF approval)
  5. REACTIVATED (restore access + credit back frozen days) or TERMINATED_WITH_SETTLEMENT (refund unused prepaid days minus verified chargeback/fraud liabilities per T&Cs).

Please inspect apps/backend/src/billing/, iam/, and support/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt E — Monthly Settled-Turnover Metering, Payment Mandates & Regional Agency Rev-Share Ledger

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Monthly Settled-Turnover Metering, Payment Mandates & Regional Agency Rev-Share Ledger".

Context & Locked Business Rules:
- Replace hardcoded platformFeeRate = '15.00' in BillingSettlementService and '2.99' delivery fee in PreviewOrderHandler with DB-driven PlatformBillingPlan and branch delivery settings.
- Meter monthly net settled turnover (excluding VAT and tips) per physical venue against its regional free-turnover shield (e.g., £4,000/mo in UK; independent local shield in PK).
- Prevent cash-order collection leakage by requiring a payment mandate (Stripe BACS Direct Debit / card-on-file in UK; PayFast/Safepay mandate or Half-Yearly/Yearly prepaid plan in PK) before unlocking orders above 80% of the free shield.
- Attribute onboarded venues to regional marketing agencies via Brand.referralPartnerCode ("I Earn, You Earn" model) and credit recurring rev-share strictly on net collected, non-refunded software fees.

Please inspect apps/backend/src/billing/ and orders/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt F — Loyalty Multi-Currency Valuation, Transactional Outbox & Background Workers

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Loyalty Multi-Currency Valuation, Transactional Outbox & Background Workers".

Context & Code-Verified Gaps:
- Replace hardcoded '0.01' loyalty redemption valuation in CheckoutOrderHandler with currency-scoped LoyaltyProgramPolicy valuation rules and full/partial refund clawback handling.
- Add a persistent transactional outbox polling/relay worker so domain events published via InMemoryEventBus survive process restarts reliably.
- Add scheduled background workers for loyalty point maturation/expiry and monthly billing cycle rollovers.
- Enforce HMAC signature verification on 3PL delivery webhooks (replacing unverified SimulatedCourierAdapter acceptance in production).

Please inspect apps/backend/src/loyalty/, orders/, and core/events/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

---

## 3. Frontend POS Shell, Onboarding & Hardware (`@foodapp/frontend`)

### Prompt G — Responsive Left-Rail POS Shell, Slide-Over Drawers & Render Hygiene Refactor

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Responsive Left-Rail POS Shell, Slide-Over Drawers & Render Hygiene Refactor".

Context & Code-Verified Gaps:
- Replace the top-bar pill navigation in apps/frontend/src/routes/pos/_authenticated.tsx with a responsive Left Navigation Rail (mobile drawer, tablet icon rail, desktop sidebar) optimized for PWA across Windows, Linux, macOS, iOS, and Android.
- Add slide-over item/modifier customization drawers in POS Register (apps/frontend/src/routes/pos/_authenticated/register.tsx).
- Fix render-time ref mutation in register.tsx (if (prevBranchRef.current !== branchId)) using clean key={branchId} remounting, and fix the truncated VITE_API_URL=http: in apps/frontend/.env.example.

Please inspect apps/frontend/src/routes/pos/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt H — Multi-Region Onboarding, Regional T&Cs Acceptance & 5-Category / 10-Item Starter Wizard

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Multi-Region Onboarding, Regional T&Cs Acceptance & 5-Category / 10-Item Starter Wizard".

Context & Locked Business Rules:
- Upgrade apps/frontend/src/routes/register-brand.tsx from prototype HOME_KITCHEN defaults to support:
  1. Single-Branch Restaurant (primary commercial focus)
  2. Standard Multi-Branch Plan or Custom Quote (open brand choice without hardcoded branch-count caps)
- Capture region selection (GB, PK, US, CA, AU), local billing plan choice (Free shield, Promo Pro, Half-Yearly/Yearly prepaid), explicit regional T&Cs (TOC) & SLA acceptance, Brand.isVatRegistered toggle, and optional referralPartnerCode.
- Include a 1-click 5-category / 10-item starter menu template selector during onboarding so new restaurants launch in under 3 minutes.

Please inspect apps/frontend/src/routes/register-brand.tsx first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt I — Full POS Catalog & Modifier Management UI

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Full POS Catalog & Modifier Management UI".

Context & Code-Verified Gaps:
- Upgrade apps/frontend/src/routes/pos/_authenticated/catalog.tsx (which currently only creates basic items under categories[0]) into a complete POS catalog manager:
  - Category list, create, rename, reorder, and soft-delete
  - MenuItem edit, price override, availability toggle, and soft-delete
  - ItemModifier group creation and option pricing
  - Nutrition info JSONB editor, Natasha's Law allergen flags, and per-item VAT rate selector (respecting Brand.isVatRegistered).

Please inspect apps/frontend/src/routes/pos/_authenticated/catalog.tsx and generated API models first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt J — Pluggable 80mm Thermal Printer Adapter & Supported-Printer Matrix (PWA Phase 1)

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Pluggable 80mm Thermal Printer Adapter & Supported-Printer Matrix (PWA Phase 1)".

Context & Locked Business Rules:
- Phase 1 ships as an installable cross-OS PWA (Windows, Linux, macOS, iOS, Android), deferring native iOS/Android Capacitor wrappers to Phase 2.
- Build a ThermalPrinterPort abstraction replacing raw window.print() in routes/orders.$orderId.tsx with:
  - Universal 80mm @media print receipt and kitchen docket templates (working with any OS-installed USB/Bluetooth/LAN thermal printer driver)
  - Optional local print-bridge / WebUSB / WebBluetooth adapter where supported by browser, paired with an in-app Supported Printer Matrix (e.g., Epson TM-T20III/m30II, Star TSP143III, Xprinter XP-80) and a 1-tap "Test Print" diagnostic in POS Settings.

Please inspect apps/frontend/src/routes/orders.$orderId.tsx and apps/frontend/src/lib/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```
