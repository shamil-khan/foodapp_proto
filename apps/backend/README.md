# FoodApp Backend (`@foodapp/backend`)

The core API service powering **FoodApp (`fapp`)** across storefront web/mobile ordering, in-store Point of Sale (POS) terminals, Kitchen Display Systems (KDS), and platform operations.

## Platform Overview (Functional Capabilities)

- **Multi-Format Seller Onboarding:** Supports commercial restaurant branches, online-only cloud/dark kitchens, and residential home kitchens with configurable dine-in, takeaway, public collection drop points, and platform delivery channels.
- **Storefront & Offline-Ready POS Ordering:** Handles live customer cart quoting, promo codes, mobile/web checkout with real-time order tracking, and offline POS receipt batch syncing.
- **Zero-Trust Role & Support Governance:** Enforces strict separation between customers, restaurant/branch staff, and platform specialists, including custom branch roles and time-bound, brand-approved JIT support tickets.
- **Automated Financial Ledger & Loyalty:** Calculates territorial taxes and platform commissions via double-entry accounting, nets online payouts against cash/COD commissions, and manages multi-scope loyalty points with maturation and audit controls.

---

## 1. Jurisdiction, Tech Stack & Core Conventions

- **Jurisdiction & Currency:** Multi-region platform baseline (initially launched with `GBP` / `£`, pluggable `VatCalculationStrategy`, regional payment rails, privacy compliance, and `DeliveryProviderPort` 3PL integrations).
- **Runtime & Framework:** Node.js + TypeScript + Hono (`@hono/zod-openapi`, `@scalar/hono-api-reference`) + Zod v4 + PostgreSQL 18 + Redis 8 (`@inferdi/inferdi` DI, `UnitOfWork` & `ReadRepository`).
- **Monetary Precision Standard:** Strictly use **`decimal.js`** (`Decimal` with `precision: 20, rounding: Decimal.ROUND_HALF_UP`) across all pricing, VAT calculations (`allocateLineVatWithRemainder`), loyalty conversions, and double-entry journal postings—never native JS `number` floats. Allocate minor-unit (`0.01`) rounding remainders deterministically to the largest line item.
- **Architecture:** Modular Monolith with strict **Hexagonal / Ports-and-Adapters** boundaries across **7 bounded contexts** (`iam`, `support`, `brand`, `catalog`, `orders`, `billing`, `loyalty`, plus `core` and `config`). Cross-module communication occurs strictly via typed Ports, Sagas (`PgSagaRepository`), and `EventBus` (post-commit).

## 2. Bounded Contexts (`apps/backend/src/`)

1. **`iam` (`src/iam/`):** Zero-trust four-actor authentication and PBAC (`ANONYMOUS`, `CUSTOMER` via Better Auth `phoneNumber` OTP + non-prod `POST /api/auth/customer/phone-login`, `POS_STAFF` via `pos_staff_token` shift JWT supporting `username` or email login and `GET/POST /api/pos/staff`, `PLATFORM_STAFF` via `POST /api/admin/auth/login`), dynamic tenant roles (`StaffRole`), granular `StaffDirectPermission` overrides (`ALLOW`/`DENY` with `validFrom`/`expiresAt`), live Redis permission caching (`RolePermissionCache`), single-cookie branch switching (`POST /api/pos/auth/switch-branch`), UK IP fallback (`GET /api/geo/ip`), and synced customer preferences (`CustomerAddress`, `CustomerSavedSearch` capped at 25/user, `CustomerFavorite`, `POST /api/customers/me/sync-guest`).
2. **`support` (`src/support/`):** Brand-authorized Just-In-Time (JIT) `SupportTicket` lifecycle (`POST /api/pos/support-tickets`, `PATCH /api/pos/support-tickets/:ticketId/revoke`), catalog-update menu attachments, and immutable `SupportTicketAuditLog` recording for platform specialist interventions (`X-Support-Ticket-Id`).
3. **`brand` (`src/brand/`):** Multi-branch tenant hierarchy (`Restaurant` + `RestaurantBranch` for `RESTAURANT_BRANCH`, `HOME_KITCHEN`, `CLOUD_KITCHEN` with `county`, `servesOnline`, and nullable `logoUrl`), slug routing (`/api/brands/:brand`, `/api/brands/:brand/:city/:branch`), `skip`/`take` location-filtered discovery (`GET /api/brands`), admin/POS list queries (`GET /api/admin/brands`, `GET /api/pos/brands/branches`), home-kitchen residential address privacy & drop points (`projectBranchLocationForViewer`), 1-hour Redis `BUSY_PAUSED` status locks (`BranchStatusCache`), and `BrandOnboardingSaga` coordination.
4. **`catalog` (`src/catalog/`):** Storefront categories (`GET /api/pos/catalog/categories`), menu items (with nullable `imageUrl`), modifiers, ingredient hashtag filtering (`#cheese`), `skip`/`take` UK cross-brand dish discovery (`GET /api/catalog/discovery/items`), `PricingPolicy` workflows (`CENTRAL_LOCKED`, `BRANCH_DIRECT`, `BRANCH_APPROVAL_REQUIRED`, `THRESHOLD_HYBRID`), `BranchMenuOverride` price proposals/approvals, `CatalogBranchProjection`, and 3-tier read-through `MenuSnapshot` caching (`Redis -> MenuSnapshot -> SQL` via `BranchCatalogSyncSaga`).
5. **`orders` (`src/orders/`):** Hybrid client/Redis storefront cart (`RedisCartService`), customer order history (`GET /api/orders/me`), stateless authoritative `PreviewOrderHandler` & `CheckoutOrderHandler`, immutable `OrderLineItem` snapshots (`modifiersSnapshot` JSONB + `vatRateSnapshot` + `vatAmountSnapshot` + `allergenFlagsSnapshot`), named order state machines (`HOME_KITCHEN_SIMPLE`, `STANDARD_RESTAURANT`, `FULL_KDS_DELIVERY`), KDS station ticket routing (`KdsTicketVisitor`), `DeliveryProviderPort` dispatch + webhooks, SSE streams (`Last-Event-ID`), `OrderCheckoutSaga`, `OrderSettlementSaga`, and offline POS batch sync (`POST /api/pos/orders/sync`).
6. **`billing` (`src/billing/`):** Branch `paymentCapabilities` policies, `PaymentGatewayPort` (`ONLINE_GATEWAY`) + `CardTerminalPort` (`CARD_TERMINAL`), `CASH`, `COD`, `LOYALTY_POINTS`, double-entry accounting ledger (`FinancialLedger` + `MerchantSettlement` enforcing `SUM(debit) === SUM(credit)`), territorial commission VAT invoices, refunds (`POST /api/billing/refunds`), and on-demand B2B merchant netting/payouts (`POST /api/billing/merchants/:restaurantId/settle`).
7. **`loyalty` (`src/loyalty/`):** Append-only unified points ledger (`LoyaltyLedger` across `PLATFORM` & `MERCHANT` scopes for `CUSTOMER` & `MERCHANT` holders), checkout holds (`HELD`), maturation window (`PENDING_MATURATION` -> `AVAILABLE`), and legal/force-majeure governance (`AUDIT_HOLD`, `FROZEN`, `PAUSED_REDEEM`, `REVOKED`).

## 3. Shared Cross-Cutting Infrastructure (`src/core/`)

- **Enforced Tenant Scoping (`ScopedRepository`), `UnitOfWork` & `ReadRepository`:** Tenant-owned repositories (`OrderRepository`, `BillingRepository`, `LoyaltyRepository`, `SupportTicketRepository`) extend `ScopedRepository` (`resolveBranchScope`, `resolveRestaurantScope`, `resolveUserScope`), execute reads via `ReadRepository` (`DbReader`: `findById`, `findOne`, `findMany`, `exists`), and execute atomic writes via `UnitOfWork` (`uow.transaction(tx)`).
- **API Validation & Idempotency:** Zod v4 OpenAPI schemas (`openApiValidationHook`) on all routes; Redis-backed `Idempotency-Key` response-caching middleware (`idempotencyMiddleware` storing **SHA-256 request body hash** + cached response, `30s` lock TTL, `24h` cache TTL) on `/api/orders/checkout` and `/api/pos/orders/sync`.
- **Event Transport & Mobile Push:** `EventBus` port backed by `InMemoryEventBus` + Hono `streamSSE` in prototype mode, with idempotent saga/event consumers (`ProcessedEvent` table) published strictly post-commit. Mobile iOS/Android clients use foreground SSE with `Last-Event-ID` / `afterVersion` reconnect catch-up + `NotificationPort` (`ConsoleCaptureNotifier` in dev).
- **Offline POS Sync (`POST /api/pos/orders/sync`):** Lives inside `orders`; accepts client `clientOrderId` deduplication keys, terminal-prefixed receipt numbers (`posTerminalId`, `posReceiptNumber`), offline price/VAT snapshots, dual timestamps (`occurredAt` vs. `syncedAt`), and max 50 orders per batch.

## 4. Documented Architectural Criticisms & Known Risks

| Area                         | Identified Risk                                                                                 | Prototype Mitigation / Guardrail                                                        | Production Trigger                                            |
| :--------------------------- | :---------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| **In-Memory EventBus**       | Process crash between Postgres `COMMIT` and emit drops events (`OrderSettled` / `OrderPlaced`). | All listeners are idempotent (`ProcessedEvent`) behind `EventBus`.                      | Add `outbox_events` table + relay worker before live traffic. |
| **VAT & Penny Rounding**     | Float math causes `0.01` imbalances failing `SUM(debit) === SUM(credit)`.                       | Mandate **`decimal.js`** (`ROUND_HALF_UP`) + remainder allocation to largest line item. | Keep `decimal.js`; add daily ledger trial-balance check.      |
| **Tenant Scope Leaks**       | Forgotten `WHERE branchId` causes cross-tenant data leaks.                                      | Mandatory **`ScopedRepository(requestContext)`** wrapper; forbid raw table access.      | Add lint rule + optional Postgres RLS.                        |
| **Idempotency Collisions**   | Reusing `Idempotency-Key` with altered payload returns wrong order.                             | Compare `SHA-256` request body hash; reject mismatches with `422`.                      | Keep Redis + Postgres unique fallback.                        |
| **Cancel vs. KDS Race**      | Customer cancel colliding with kitchen `READY_FOR_PICKUP`.                                      | Optimistic locking (`rowVersion` column) on all `Order` state transitions.              | Keep optimistic locking in production.                        |
| **3PL Courier Variance**     | 3PL courier webhook & age-verification edge cases.                                              | Normalized `DeliveryProviderPort` + store raw `providerPayloadSnapshot`.                | Build dedicated adapter per regional 3PL provider.            |
| **Negative Loyalty / Holds** | Post-spend `REVOKED` entries push balances negative; abandoned holds linger.                    | Allow negative balance (blocking redemption); manual hold-release endpoint.             | Enable Stale Hold Reaper & Maturation Sweep crons.            |
| **Cash/COD Credit Risk**     | Cash/COD takeaways rack up unpaid `MerchantCashReceivable` commissions.                         | Enforce `maxReceivableCreditLimitGbp`; auto-disable `CASH`/`COD` if breached.           | Automate Direct Debit / card-on-file settlement.              |
## 5. Order -> Billing -> Loyalty Flows & Deferred Production Crons

### 5.1 Cart, Territorial VAT Pricing & Immutable Order Snapshots (`orders`)

- **Hybrid Cart:** Guests edit locally; authenticated `CUSTOMER` accounts optionally sync `{ menuItemId, quantity, modifierIds }` to Redis (`cart:<userId>:<branchId>`, 24h TTL) via `PUT /api/orders/cart/:branchId` (with `mergeWithExisting` support).
- **Authoritative Checkout (`POST /api/orders/checkout`):** Re-hydrates live branch `operationalStatus`, branch `paymentCapabilities` (`CASH`, `COD`, `CARD_TERMINAL`, `ONLINE_GATEWAY`, `LOYALTY_POINTS` per channel), `BranchMenuOverride` prices, item-level territorial VAT rates, time/day-limited `Promotion` codes, and loyalty eligibility flags (`allowLoyaltyEarn`, `allowLoyaltyRedeem`) atomically.
- **Immutable Snapshots:** Freezes `itemName`, `frozenPrice`, `vatRateSnapshot`, `vatAmountSnapshot`, `allergenFlagsSnapshot`, and domain-typed `OrderItemModifierSnapshot[]` (stored as `JSONB` `modifiersSnapshot` on `OrderLineItem`).

### 5.2 Order State Machines & Delivery Dispatch (`orders`)

- **Named System State Machines:** Canonical `OrderStatus` union (`PENDING_PAYMENT`, `PLACED`, `ACCEPTED`, `PREPARING`, `PACKING`, `READY_FOR_PICKUP`, `OUT_FOR_DELIVERY`, `COMPLETED`, `CANCELLED`, `REJECTED`). Branches receive a registered machine at onboarding (`HOME_KITCHEN_SIMPLE`, `STANDARD_RESTAURANT`, `FULL_KDS_DELIVERY`); `Order` stores `stateMachineCode`.
- **Cross-Cutting Cancel/Reject Guards:** Enforces stage-aware cancellation/rejection from non-terminal states using `rowVersion` optimistic locking (`PATCH /api/orders/:id/status`).
- **Delivery Dispatch (`DeliveryProviderPort`):** Supports `MERCHANT_SELF_DELIVERY` and `EXTERNAL_3PL` adapters (`SimulatedUkCourierAdapter`) + normalized webhooks `POST /api/webhooks/delivery/:provider`.

### 5.3 Strict `Order -> Billing -> Loyalty` Lifecycle & Double-Entry Accounting (`billing` & `loyalty`)

1. **Checkout Hold (`loyalty`):** If eligible (`allowLoyaltyRedeem = true` and program `ACTIVE`), `OrderCheckoutSaga` emits `LoyaltyHoldRequested` and `LoyaltySettlementService.holdCheckoutPoints()` places a `HELD` reservation on `AVAILABLE` customer points (`PLATFORM` or `MERCHANT` scope, single wallet per order), rolling back the order (`OrderCancelledOrRejected`) on `LoyaltyHoldFailed`.
2. **Double-Entry Financial Settlement (`billing` — Disclosed Agent Model):**
   - **`ONLINE_GATEWAY` / `CARD_TERMINAL`:** Debits `PLATFORM_GATEWAY_CLEARING` (+ `LOYALTY_LIABILITY_REDEEMED` if points redeemed); credits `MERCHANT_PAYABLE`, `PLATFORM_COMMISSION_REVENUE`, and `UK_OUTPUT_VAT_PAYABLE` (territorial VAT on platform commission).
   - **`CASH` / `COD`:** Debits `MERCHANT_CASH_RECEIVABLE` for platform commission + commission VAT; credits `PLATFORM_COMMISSION_REVENUE` + `UK_OUTPUT_VAT_PAYABLE`.
   - **Invariant:** Every journal posting (`FinancialLedgerAggregate.assertBalanced`) enforces `SUM(debit) === SUM(credit)` using `Decimal` before commit.
3. **Loyalty Maturation & Governance Gate (`loyalty`):**
   - Only after `billing` posts balanced journal entries (`BillingSettlementRecorded`) does `LoyaltySettlementEventHandler` convert `HELD -> REDEEMED` and credit `PENDING_MATURATION` points (`maturesAt = now + maturationDays`).
   - Cancelled/failed checkouts auto-release `HELD -> RELEASED`. Post-settlement refunds (`POST /api/billing/refunds`) debit `MERCHANT_PAYABLE` and credit `PLATFORM_GATEWAY_CLEARING`.
   - **Governance States:** Both `PLATFORM` and `MERCHANT` programs (`LoyaltyProgramPolicy`) support `ACTIVE`, `PAUSED_REDEEM`, `FROZEN` (force-majeure freeze with `freezeExpiry` flag), `AUDIT_HOLD` (blocks maturation past `maturesAt` pending auditor review via `POST /api/loyalty/entries/:entryId/audit`), and append-only `REVOKED` clawbacks.
4. **B2B Merchant Netting & Payout (`POST /api/billing/merchants/:restaurantId/settle`):**
   - Nets `MERCHANT_PAYABLE` (online orders) against `MERCHANT_CASH_RECEIVABLE` (cash/COD commissions), publishes `MerchantLoyaltyOffsetRequested` so `loyalty` redeems matured `MERCHANT` points (`B2B_SETTLEMENT_OFFSET`) to offset platform fees, enforces `isActiveOverride` suspension holds, and records manual bank payout confirmation (`markPaidReference`) in prototype mode.

### 5.4 Deferred Production Crons (`DEFERRED_CRONS.md`)

Zero background schedulers run in prototype mode; wire these existing idempotent service methods to a production scheduler (e.g., BullMQ repeatable jobs) before launch:

1. **Transactional Outbox Relay (`Every 1–5s`):** `OutboxRelayService.flushPendingBatch()` (replaces `InMemoryEventBus` post-commit emit).
2. **Loyalty Maturation Sweep (`Daily 01:00 UTC`):** `LoyaltyService.promoteMaturedEntries()` (`PENDING_MATURATION -> AVAILABLE` where `maturesAt <= NOW()` and no `AUDIT_HOLD` / `FROZEN`).
3. **Loyalty Expiration Sweep (`Daily 01:30 UTC`):** `LoyaltyService.expireStalePoints()` (skips entries where `freezeExpiry = true`).
4. **Stale Checkout & Hold Reaper (`Every 5 mins`):** `OrderCheckoutReaper.expireAbandonedCheckouts()` (releases `HELD` points & cancels `PENDING_PAYMENT` orders `> 15 mins`).
5. **B2B Merchant Netting & Payout Batch (`Daily / Weekly 02:00 UTC`):** `BillingSettlementService.settleAllEligibleMerchants()` (skips `FROZEN` merchants; applies rolling reserve if configured).
6. **B2B Milestone & Contest Evaluator (`End-of-Period` — Future Vision):** `LoyaltyContestService.evaluatePeriodAwards()` (idempotent period keys for volume milestones and _Customer/Restaurant of the Day/Week/Month_).

---

## 6. Run, Verification & Test Commands

```bash
pn db:reset                                         # Reset DB, apply migrations, codegen & seeds
pnpm --filter @foodapp/backend dev                  # Start Hono API server (http://localhost:3000)
pnpm --filter @foodapp/backend fixed                # Biome format & lint check
pnpm --filter @foodapp/backend exec tsc --noEmit    # Strict TypeScript check
pnpm --filter @foodapp/backend test:unit            # Run fast unit test suite
pnpm --filter @foodapp/backend test:integration     # Run PostgreSQL + Redis integration tests
pnpm --filter @foodapp/backend test:smoke           # Run live HTTP smoke tests
pnpm --filter @foodapp/backend test:coverage        # Run all suites with V8 coverage thresholds
```
