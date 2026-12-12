# FoodApp (`fapp`) — Exhaustive Copy-Paste Task-to-ADR Execution Prompts

> **Rule Applied**: Never guess — verify via code.  
> **Catalog Task Status (Code-Verified)**: **PARTIALLY DONE (Cannot be marked 100% done until verified against remaining catalog files).**  
> - **Confirmed Done**: `Category`, `MenuItem`, `ItemModifier`, `BranchMenuOverride`, `MenuSnapshot`, `CatalogBranchProjection`, `deletedAt`/`deletedBy` columns, `CreateMenuItemHandler`, `UpdateMenuItemPriceHandler`, `BranchCatalogSyncSaga`, and Redis `MenuSnapshot` compilation.
> - **Verified Incomplete / Missing**: `apps/frontend/src/routes/pos/_authenticated/catalog.tsx` (currently only creates items under `categories[0]`, lacks category CRUD, item edit/soft-delete, modifier groups, nutrition/allergens, and per-item VAT overrides), `CatalogTemplatePack` / `pnpm db:seed-templates`, and unverified handlers in `apps/backend/src/catalog/`.

---

## How to Use This File

1. Copy **one** fenced `text` prompt block at a time and paste it into a new chat session to start **Step 1 (Architectural Q&A)** for that ADR.
2. Attach the listed source paths before starting Step 1 so the agent verifies the exact code rather than guessing.
3. No ADR numbers are pre-assigned; assign your repository's next sequential ADR number when saving under `docs/adr/`.

---

## 1. Database & Seeding Foundation (`@foodapp/db`)

### Prompt 01 — Regional Billing Plans, Add-Ons & Prepaid Term Lock Schema

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/db:
"Regional Billing Plans, Add-Ons & Prepaid Term Lock Schema".

Context & Locked Business Rules:
- Multi-region support (GB/GBP, PK/PKR, US/USD, CA/CAD, AU/AUD) where each region defines its own independent, fixed local pricing and free settled-turnover shield (zero cross-currency FX conversion).
- Primary focus on Single-Branch Restaurants, plus open brand choice between Standard Multi-Branch Plan and Custom Quote (no hardcoded branch-count limits).
- Promotional subscriptions (e.g., 50% off for 3-6 months) and discounted Half-Yearly / Yearly prepaid plans snapshot the active plan onto the Brand at checkout and remain 100% locked and untouched until commitmentEndsAt expires.
- Tables & columns needed: PlatformBillingPlan, PlatformBillingAddon, and Brand columns (billingPlanSnapshot, commitmentEndsAt, referralPartnerCode).

Please inspect packages/db/src/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 02 — Regional Legal T&Cs (TOC), SLAs, Notice Periods & Compliance Audit Schema

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/db:
"Regional Legal T&Cs (TOC), SLAs, Notice Periods & Compliance Audit Schema".

Context & Locked Business Rules:
- Zero-loophole legal compliance: every region (GB, PK, US, CA, AU) has its own versioned Terms & Conditions (TOC), SLAs, and mandatory notice periods (for fee changes, fraud holds, and account deactivation) presented explicitly during sign-up.
- Track acceptance on Brand (termsAcceptedVersion, termsAcceptedAt, acceptedIp, acceptedActorId).
- Add BillingComplianceAuditLog table and Brand.fraudHoldStartedAt / complianceStatus columns to support the 5-step fraud due-process workflow and paused prepaid clocks.

Please inspect packages/db/src/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 03 — Free-Tier Anti-Gaming Deduplication & Tax Registration Schema

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/db:
"Free-Tier Anti-Gaming Deduplication & Tax Registration Schema".

Context & Locked Business Rules:
- Prevent restaurant owners from recreating accounts every month to reset the regional free settled-turnover shield by storing normalized physical street address + postcode/postal sector + verified payout/gateway account fingerprint on BrandBranch / Brand.
- Add Brand.isVatRegistered (default false for UK startups under the £90k/yr HMRC VAT registration threshold) and regional tax profile fields (UK HMRC VAT vs. Pakistan PRA/SRB/KPRA provincial GST).

Please inspect packages/db/src/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 04 — Starter Catalog Template Schema, Nutrition JSONB & On-the-Fly Seeder Utility

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/db and @foodapp/backend:
"Starter Catalog Template Schema, Nutrition JSONB & On-the-Fly Seeder Utility".

Context & Locked Business Rules:
- Add CatalogTemplatePack and CatalogTemplateItem tables (plus MenuItem.nutritionInfo JSONB if not already present in packages/db/src).
- Build a standalone CLI utility (pnpm db:seed-templates) and a PLATFORM_STAFF-gated admin trigger to populate and update starter menu packs (5 categories / 10 sample items with platform images, nutrition, allergens, and regional tax defaults for UK and Pakistan) on the fly before production without touching structural migrations.

Please inspect packages/db/src/ and apps/backend/src/catalog/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

---

## 2. Backend Domain, Compliance & Billing Engine (`@foodapp/backend`)

### Prompt 05 — Catalog Full CRUD, Soft-Delete & Starter Pack Cloning

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Catalog Full CRUD, Soft-Delete & Starter Pack Cloning".

Context & Code-Verification Rule:
- Never guess what is already implemented in apps/backend/src/catalog/. First audit every handler, aggregate, domain event, and route in apps/backend/src/catalog/ and packages/db/src/.
- Verify and specify missing Category & MenuItem update and soft-delete handlers (deletedAt/deletedBy already exist in schema), ItemModifier CRUD, nutritionInfo JSONB handling, and 1-click cloning of a CatalogTemplatePack into a newly onboarded branch.

I will attach apps/backend/src/catalog/ and packages/db/src/. Please inspect them first and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 06 — Server-Side Profanity & 18+ Content Moderation Guard

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Server-Side Profanity & 18+ Content Moderation Guard".

Context & Locked Business Rules:
- Enforce server-side profanity, hate-speech, and 18+/restricted content validation across Brand names/descriptions, Category names, MenuItem names/descriptions, and ItemModifier labels on both create and update commands.
- Ensure consistent error codes (400/422) surfaced cleanly in OpenAPI 3.1 schemas and frontend forms.

Please inspect apps/backend/src/brand/, catalog/, and core/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 07 — Regional Tax Calculation Engine (UK VAT & Pakistan Provincial GST)

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Regional Tax Calculation Engine (UK VAT & Pakistan Provincial GST)".

Context & Code-Verified Gaps:
- Replace hardcoded 20% VAT defaults in order preview/checkout with regional, brand-aware tax rules using Decimal.js half-up arithmetic and penny-remainder allocation:
  - UK (GB): Respect Brand.isVatRegistered (0% when false; 0% cold takeaway vs. 20% hot/dine-in when true).
  - Pakistan (PK): Support provincial GST rates (SRB Sindh, PRA Punjab, KPRA KPK — e.g., card/digital vs. cash rate differentiation) and prepare an extensible hook for future FBR POS real-time invoice reporting.

Please inspect apps/backend/src/orders/ and billing/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 08 — Permission-Gated Regional Billing Plans & Legal T&Cs Governance

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Permission-Gated Regional Billing Plans & Legal T&Cs Governance".

Context & Locked Business Rules:
- Gate all regional billing plan edits, add-on pricing, versioned T&Cs (TOC), SLAs, and notice periods behind explicit PLATFORM_STAFF permissions (platform:billing-plans:manage, platform:legal-docs:manage).
- Enforce active contract grandfathering: editing a PlatformBillingPlan or PlatformTermsDocument affects new sign-ups and post-expiry renewals (after mandatory advance notice), while active Half-Yearly / Yearly prepaid commitments remain strictly untouched until commitmentEndsAt.

Please inspect apps/backend/src/billing/ and iam/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 09 — 5-Step Fraud & Compliance Due-Process Procedure (Zero Immediate Termination)

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"5-Step Fraud & Compliance Due-Process Procedure (Zero Immediate Termination)".

Context & Locked Business Rules:
- Never immediately terminate or forfeit a paid restaurant account. Enforce a strict 5-step procedural state machine with immutable audit logging in BillingComplianceAuditLog:
  1. RISK_FLAGGED (automated risk signal; zero service disruption)
  2. NOTICE_ISSUED (formal written notice + mandatory 7-14 day cure/evidence window)
  3. PAYOUT_HOLD_REVIEW (escrow settlement payout hold if unresolved or confirmed bank/chargeback fraud; pause commitmentEndsAt prepaid clock day-for-day)
  4. APPEAL_UNDER_REVIEW (merchant evidence submission + four-eyes sign-off by a second PLATFORM_STAFF reviewer via platform:compliance:approve)
  5. REACTIVATED (restore access + extend commitmentEndsAt by exact paused days) or TERMINATED_WITH_SETTLEMENT (refund unused prepaid days minus verified chargeback/fraud liabilities per T&Cs).

Please inspect apps/backend/src/billing/, iam/, and support/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 10 — Monthly Settled-Turnover Metering & Anti-Leakage Payment Mandates

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Monthly Settled-Turnover Metering & Anti-Leakage Payment Mandates".

Context & Locked Business Rules:
- Replace hardcoded platformFeeRate = '15.00' in BillingSettlementService and '2.99' delivery fee in PreviewOrderHandler with DB-driven PlatformBillingPlan and branch delivery settings.
- Meter monthly net settled turnover (COMPLETED orders, excluding VAT and tips) per deduplicated physical venue against its regional free-turnover shield.
- Eliminate cash-order overage collection leakage by requiring a payment mandate (Stripe BACS Direct Debit / card-on-file in UK; PayFast/Safepay mandate or Half-Yearly/Yearly prepaid plan in PK) before a venue can exceed 80% of its free turnover shield.

Please inspect apps/backend/src/billing/ and orders/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 11 — Regional Marketing Agency "I Earn, You Earn" Attribution & Rev-Share Ledger

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Regional Marketing Agency 'I Earn, You Earn' Attribution & Rev-Share Ledger".

Context & Locked Business Rules:
- Support regional marketing agency partnerships on a recurring revenue-share basis ("I Earn, You Earn"), strictly isolated by region (never mixing UK and Pakistan campaigns/attribution).
- Track Brand.referralPartnerCode at sign-up, provide a read-only Agency Partner attribution view of onboarded venues and monthly software tiers, and compute agency rev-share strictly on net collected, non-refunded software subscription and overage fees (with automatic clawback on refunded/fraud-reversed invoices).

Please inspect apps/backend/src/billing/ and brand/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 12 — Loyalty Multi-Currency Valuation & Refund Clawback Engine

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Loyalty Multi-Currency Valuation & Refund Clawback Engine".

Context & Code-Verified Gap:
- Replace hardcoded '0.01' loyalty point redemption math in CheckoutOrderHandler with currency-scoped LoyaltyProgramPolicy valuation rules (so GBP, PKR, USD, CAD, and AUD each calculate point redemption accurately in Decimal.js).
- Implement full and partial order refund clawback rules so earned/redeemed loyalty points are reversed consistently via LoyaltyWalletAggregate.

Please inspect apps/backend/src/loyalty/ and orders/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 13 — Transactional Outbox Relay, Scheduled Workers & Webhook HMAC Verification

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Transactional Outbox Relay, Scheduled Workers & Webhook HMAC Verification".

Context & Code-Verified Gaps:
- Add a persistent transactional outbox polling/relay worker so domain events published via InMemoryEventBus survive process restarts and guarantee at-least-once delivery.
- Add scheduled background workers for loyalty point maturation/expiry, monthly billing cycle rollovers, and fraud cure-window deadline alerts.
- Enforce HMAC signature verification on 3PL delivery webhooks (replacing unverified SimulatedCourierAdapter acceptance in production).

Please inspect apps/backend/src/core/events/, orders/, loyalty/, and billing/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 14 — Payment Gateway (Stripe / PayFast / Safepay) & SMS OTP Adapter Wiring

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/backend:
"Payment Gateway (Stripe / PayFast / Safepay) & SMS OTP Adapter Wiring".

Context & Code-Verified Gaps:
- Replace DeterministicMockGateway in production with regional payment adapter implementations: Stripe (UK/US/CA/AU card + BACS/ACH Direct Debit mandates) and PayFast / Safepay / Raast QR recording (Pakistan), while keeping Counter Cash / PDQ Terminal recording first-class.
- Wire a production SMS/WhatsApp OTP provider for LoginCustomerPhoneHandler (which currently returns 403 OTP_VERIFICATION_REQUIRED in production) or gate public consumer phone login until configured.

Please inspect apps/backend/src/billing/, orders/, and iam/ first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

---

## 3. Frontend POS Shell, Onboarding & Hardware (`@foodapp/frontend`)

### Prompt 15 — Responsive Left-Rail POS Shell & Cross-OS PWA Layout

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Responsive Left-Rail POS Shell & Cross-OS PWA Layout".

Context & Code-Verified Gaps:
- Replace the top-bar pill navigation in apps/frontend/src/routes/pos/_authenticated.tsx with a responsive Left Navigation Rail (collapsible mobile drawer, tablet icon rail, desktop sidebar) optimized for installable PWAs across Windows, Linux, macOS, iOS, and Android.
- Fix apps/frontend/.env.example truncated VITE_API_URL=http:.

Please inspect apps/frontend/src/routes/pos/_authenticated.tsx first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 16 — POS Register Slide-Over Item/Modifier Drawers & Branch-Switch Hygiene

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"POS Register Slide-Over Item/Modifier Drawers & Branch-Switch Hygiene".

Context & Code-Verified Gaps:
- Upgrade apps/frontend/src/routes/pos/_authenticated/register.tsx with fast slide-over item customization and modifier selection drawers, split payment modes (Cash, Card PDQ, Raast/Wallet), and offline sync status indicators.
- Refactor branch-switch state reset in register.tsx from render-time ref mutation (if (prevBranchRef.current !== branchId)) to clean key={branchId} remounting.

Please inspect apps/frontend/src/routes/pos/_authenticated/register.tsx and apps/frontend/src/lib/idb-pos-queue.ts first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 17 — Multi-Region Onboarding, Legal T&Cs Acceptance & 5-Cat / 10-Item Starter Wizard

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Multi-Region Onboarding, Legal T&Cs Acceptance & 5-Cat / 10-Item Starter Wizard".

Context & Locked Business Rules:
- Upgrade apps/frontend/src/routes/register-brand.tsx from prototype HOME_KITCHEN defaults to support:
  1. Single-Branch Restaurant (primary commercial focus)
  2. Standard Multi-Branch Plan or Custom Quote (open brand choice without hardcoded branch-count limits)
- Capture region selection (GB, PK, US, CA, AU), local billing plan choice (Free shield, Promo Pro, Half-Yearly/Yearly prepaid), explicit regional T&Cs (TOC) & SLA acceptance checkbox with version display, Brand.isVatRegistered toggle, and optional referralPartnerCode.
- Include a 1-click 5-category / 10-item starter menu wizard during onboarding so new restaurants launch in under 3 minutes.

Please inspect apps/frontend/src/routes/register-brand.tsx first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 18 — Full POS Catalog, Modifier, Nutrition & VAT Management UI

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Full POS Catalog, Modifier, Nutrition & VAT Management UI".

Context & Code-Verified Gaps:
- Upgrade apps/frontend/src/routes/pos/_authenticated/catalog.tsx (which currently only creates basic items under categories[0]) into a complete POS catalog manager:
  - Category list, create, rename, reorder, and soft-delete
  - MenuItem edit, price override, availability toggle, and soft-delete
  - ItemModifier group creation and option pricing
  - Nutrition info JSONB editor, Natasha's Law allergen flags, and per-item VAT rate selector (respecting Brand.isVatRegistered).

Please inspect apps/frontend/src/routes/pos/_authenticated/catalog.tsx and generated API models first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 19 — Pluggable 80mm Thermal Printer Adapter & Supported-Printer Matrix (PWA Phase 1)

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

### Prompt 20 — KDS Kitchen Display Screen, End-of-Day Z-Read & Accountant Tax Export UI

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"KDS Kitchen Display Screen, End-of-Day Z-Read & Accountant Tax Export UI".

Context & Code-Verified Gaps:
- Complete the Kitchen Display System (KDS) station view (TerminalMode.KDS already exists in authStore) with real-time SSE order updates and bump/ready controls.
- Add an End-of-Day Z-Read cash-drawer reconciliation screen and CSV/PDF VAT & Provincial GST summary export for restaurant accountants.

Please inspect apps/frontend/src/routes/pos/ and apps/frontend/src/lib/sse-order-stream.ts first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

### Prompt 21 — Platform Admin Governance Console (Plans, T&Cs, Fraud Queue & Agency Ledger)

```text
We are creating an Architecture Decision Record (ADR) for @foodapp/frontend:
"Platform Admin Governance Console (Plans, T&Cs, Fraud Queue & Agency Ledger)".

Context & Locked Business Rules:
- Build the PLATFORM_STAFF governance UI (and read-only Agency Partner attribution view) covering:
  - Regional PlatformBillingPlan & PlatformBillingAddon management
  - Versioned PlatformTermsDocument (TOC) & SLA publishing
  - 5-Step Fraud & Compliance Due-Process queue (Risk Flag -> Cure Notice -> Payout Hold with Paused Clock -> 4-Eyes Appeal Review -> Reactivate/Settle)
  - Regional agency referralPartnerCode performance and rev-share statement view.

Please inspect apps/frontend/src/routes/ and apps/frontend/src/stores/auth-store.ts first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```

---

## 4. Production Readiness & Infrastructure (`@foodapp/backend` & Ops)

### Prompt 22 — Production Deployment, OpenTelemetry Observability & End-to-End Bug Audit Gate

```text
We are creating an Architecture Decision Record (ADR) for Production Operations & Observability:
"Production Deployment, OpenTelemetry Observability & End-to-End Bug Audit Gate".

Context & Code-Verified Gaps:
- Configure production containerization/hosting (PostgreSQL, Redis, API, PWA CDN), automated DB backup/restore runbooks, OpenTelemetry tracing, and error telemetry (@logtape/logtape sinks).
- Execute the final pre-production end-to-end bug audit across offline IndexedDB sync, 80mm receipt printing, regional tax math, and billing mandate workflows before live merchant onboarding.

Please inspect root package.json, turbo.json, and apps/backend/src/index.ts first (do not guess) and begin Step 1 Q&A (one question at a time) to finalize this ADR.
```
