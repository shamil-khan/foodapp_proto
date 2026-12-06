# ADR-020: Brand Ubiquitous Language & Published API Standardization

- **Status:** Implemented & Verified
- **Packages:** `@foodapp/db`, `@foodapp/backend`, `@foodapp/frontend`

## 1. Problem Statement & Architectural Goal

- Across the greenfield prototype, the domain evolved from a single "Restaurant" to a multi-outlet **Brand** (`brand` bounded context, `/api/brands`, `brandHandle`), yet PostgreSQL tables (`"Restaurant"`, `"RestaurantBranch"`, `"RestaurantStaff"`, `"RestaurantLayout"`), foreign keys (`"restaurantId"`), backend request/authorization primitives (`RequestContext.restaurantId`, `assertRestaurantAccess`), billing endpoints (`/api/billing/restaurant`, `/api/billing/merchants/:restaurantId/settle`), and frontend stores (`auth-store.ts`, `idb-pos-queue.ts`) still use legacy `Restaurant*` / `restaurantId` naming.
- **Goal:** Perform a clean, greenfield Ubiquitous Language cutover wiping all legacy `Restaurant*` / `restaurantId` / `activeSupportRestaurantId` naming conventions in favor of `Brand*` / `brandId` / `activeSupportBrandId` before publishing `v1` APIs, executed in three isolated bottom-up layers (`@foodapp/db` -> `@foodapp/backend` -> `@foodapp/frontend`) with explicit completion checkpoints after each layer.

## 2. Architectural Decisions (Q&A)

### Q1. Database Table & Foreign Key Rename Scope (`@foodapp/db`)

- **Considered Options:**
  - _Option A (Selected):_ Full Ubiquitous Language Alignment — Rename `"Restaurant"` -> `"Brand"`, `"RestaurantBranch"` -> `"BrandBranch"`, `"RestaurantStaff"` -> `"BrandStaff"`, `"RestaurantLayout"` -> `"BrandLayout"`, and every `"restaurantId"` foreign key -> `"brandId"`, while keeping `"Brand"."handle"` as the unique URL slug (`brandHandle` in API/DTOs). — **Pros:** 1:1 domain parity from SQL to OpenAPI with zero mapping impedance. | **Cons:** Touches migrations, seeds, `schema.generated.ts`, and all 3 workspaces (~100 files).
  - _Option B:_ Core Tables Only, Keep `Branch` Short — Rename `"Restaurant"` -> `"Brand"`, `"RestaurantBranch"` -> `"Branch"`, `"RestaurantStaff"` -> `"BrandStaff"`, and `"restaurantId"` -> `"brandId"`. — **Pros:** Shorter `Branch` table name. | **Cons:** Breaks the consistent `Brand*` aggregate prefix (`Brand`, `BrandBranch`, `BrandStaff`, `BrandLayout`).
  - _Option C:_ API & Application Layer Only, Keep SQL Names — Leave SQL tables/columns as `"Restaurant"` / `"restaurantId"` and map them in Drizzle/repositories. — **Pros:** No SQL migration changes. | **Cons:** Leaves permanent technical debt and mental translation across DB and backend code.

- **User Commentary & Trade-Off Evaluation:** User selected Option A to wipe all old naming conventions while the project is still pre-launch. Retaining `handle` on `Brand` (`brandHandle` in DTOs) preserves industry-standard URL slug semantics without colliding with `BrandOwner` staff roles.
- **Selected Implementation:**
  - Rename tables in PostgreSQL migrations/seeds (`"Brand"`, `"BrandBranch"`, `"BrandStaff"`, `"BrandLayout"`), rename all `"restaurantId"` columns/indexes/constraints to `"brandId"`, regenerate `migrations.bundle.sql`, `seed.bundle.sql`, and `packages/db/generated/schema.generated.ts`, and update `@foodapp/db` TypeScript exports.

### Q2. Published OpenAPI Route Path Standardization (`@foodapp/backend`)

- **Considered Options:**
  - _Option A (Selected):_ Clean Breaking Standardization Before `v1` Publish — Rename `GET /api/billing/restaurant` -> `GET /api/billing/brand` and `POST /api/billing/merchants/:restaurantId/settle` -> `POST /api/billing/brands/:brandId/settle` so every endpoint uses `/brands` and `:brandId` consistently. — **Pros:** 100% consistent public API surface before `v1` launch. | **Cons:** Requires regenerating OpenAPI JSON and frontend `openapi-fetch` client.
  - _Option B:_ Rename `:restaurantId` -> `:brandId` Only, Keep `/merchants` — Change `/api/billing/merchants/:restaurantId/settle` -> `/api/billing/merchants/:brandId/settle` and `/api/billing/restaurant` -> `/api/billing/brand`. — **Pros:** Keeps "merchant" financial noun. | **Cons:** Introduces a third top-level tenant noun (`merchant` vs `brand` vs `restaurant`) in external URLs.
  - _Option C:_ Keep Existing URL Paths, Rename Payload Fields Only — Keep `/api/billing/restaurant` and `/api/billing/merchants/:restaurantId/settle` URLs unchanged. — **Pros:** No URL path diff. | **Cons:** Leaves inconsistent legacy paths in the published `v1` OpenAPI specification.

- **User Commentary & Trade-Off Evaluation:** User selected Option A emphasizing strict consistency across all published API paths and parameters.
- **Selected Implementation:**
  - Standardize all OpenAPI paths, path params, query params, request bodies, and response schemas on `brand` / `brandId` (including `/api/billing/brand` and `/api/billing/brands/:brandId/settle`), then run `openapi:export` and `pnpm --filter frontend api:generate`.

### Q3. Frontend Storage Migration & Layered Execution Order (`@foodapp/frontend`)

- **Considered Options:**
  - _Option A (Selected):_ Clean Greenfield Cutover + Strict Bottom-Up Layer Checkpoints — Rename `restaurantId` -> `brandId` and `activeSupportRestaurantId` -> `activeSupportBrandId` directly in `auth-store.ts`, `idb-pos-queue.ts`, and POS/Admin routes (dev sessions re-login after `pn db:reset`); execute code generation strictly in 3 sequential passes (`@foodapp/db` -> `@foodapp/backend` -> `@foodapp/frontend`) with an explicit completion summary after each app; skip unit tests in `@foodapp/db` (`pn db:reset` + `tsc --noEmit` + backend Vitest suites cover schema integrity). — **Pros:** Zero legacy fallback code, deterministic bottom-up compilation, no redundant DB test boilerplate. | **Cons:** Existing browser `localStorage` sessions require one fresh login after reset.
  - _Option B:_ Backward-Compatible Fallback Reader on Hydration — Read `state.brandId ?? state.restaurantId` in Zustand `onRehydrateStorage`. — **Pros:** Avoids one dev re-login. | **Cons:** Retains dead `restaurantId` compatibility code that contradicts wiping all legacy naming.

- **User Commentary & Trade-Off Evaluation:** User selected Option A, explicitly requiring all old naming conventions to be wiped, code generation to proceed strictly `db` -> `backend` -> `frontend` with an explicit completion declaration after each app, and keeping `@foodapp/db` free of unnecessary unit test boilerplate.
- **Selected Implementation:**
  - Execute **Pass 1 (`@foodapp/db`)** -> verify `pn db:reset` + `tsc --noEmit` -> declare `@foodapp/db` complete; execute **Pass 2 (`@foodapp/backend`)** -> verify `pn fixed` + `tsc --noEmit` + `test:unit` + `test:coverage` + `test:smoke` + `openapi:export` -> declare `@foodapp/backend` complete; execute **Pass 3 (`@foodapp/frontend`)** -> verify `api:generate` + `fixed` + `build` -> declare `@foodapp/frontend` complete.

## 2.1 Revision Architectural Decisions (Q&A — Strict Rename-Only / No Refactoring)

> **Strict Execution Boundary:** All revision decisions below are strictly **rename-only / dead legacy artifact removal** tasks. Structural refactoring is explicitly prohibited.

### Revision Q1. Branch-Actor Enum Corrections (`@foodapp/db` & `@foodapp/backend`)

- **Considered Options:**
  - _Option A (Selected):_ Rename both misapplied `RESTAURANT` -> `BRAND` enum values to reflect the physical branch actor (`OrderMilestone`: `'BRAND_ACCEPTED'` -> `'BRANCH_ACCEPTED'`, and `OrderStateMachineCode`: `'STANDARD_BRAND'` -> `'STANDARD_BRANCH'`) across `@foodapp/db` migrations/bundles/types and `@foodapp/backend` `orders` + tests, while preserving `KitchenType` (`'BRAND_BRANCH' | 'HOME_KITCHEN' | 'CLOUD_KITCHEN'`) unchanged. — **Pros:** 100% accurate Ubiquitous Language (`Brand` = corporate umbrella, `Branch` = order-fulfilling outlet, `KitchenType` = physical facility format) with zero behavioral refactoring. | **Cons:** Requires updating 2 PostgreSQL enum definitions in `@foodapp/db` and running `pn db:reset`.
  - _Option B:_ Rename only `'BRAND_ACCEPTED'` -> `'BRANCH_ACCEPTED'` and keep `'STANDARD_BRAND'` as-is. — **Pros:** Fixes the order-acceptance actor bug while leaving state-machine codes untouched. | **Cons:** Leaves `'STANDARD_BRAND'` as an inconsistent label alongside `'HOME_KITCHEN_SIMPLE'` and `'FULL_KDS_DELIVERY'`.
  - _Option C:_ Revert `'STANDARD_BRAND'` back to `'STANDARD_RESTAURANT'` and rename `'BRAND_ACCEPTED'` -> `'BRANCH_ACCEPTED'`. — **Pros:** Restores the original kitchen archetype name for restaurant workflows. | **Cons:** Re-introduces the word `RESTAURANT` into the schema, conflicting with the goal of wiping legacy `RESTAURANT` tokens.
  - _Option D:_ Keep both `'BRAND_ACCEPTED'` and `'STANDARD_BRAND'` unchanged in `@foodapp/db` and `@foodapp/backend`. — **Pros:** Zero `@foodapp/db` changes required. | **Cons:** Leaves the inaccurate `BRAND_ACCEPTED` milestone in the `v1` database schema.

- **User Commentary & Trade-Off Evaluation:** User noted that a Brand cannot accept an order—only a Branch accepts orders—and confirmed keeping `HOME_KITCHEN` and `CLOUD_KITCHEN` as physical kitchen facility types while selecting Option A under the strict rename-only rule.
- **Selected Implementation:**
  - Rename `'BRAND_ACCEPTED'` -> `'BRANCH_ACCEPTED'` in `packages/db/migrations/005_pos_orders_promos_ledgers.sql`, `packages/db/src/types.ts`, and `apps/backend/src/orders/infrastructure/order-repository.ts`.
  - Rename `'STANDARD_BRAND'` -> `'STANDARD_BRANCH'` in `packages/db/migrations/011_orders_billing_loyalty.sql`, `packages/db/seeds/03_catalog_branches.sql`, `apps/backend/src/orders/domain/{order-events.ts,order-state-machines.ts,order-aggregate.ts}`, and order unit tests, then regenerate SQL bundles (`db:bundle`).

### Revision Q2. Loyalty & Admin API `brandId` / `brandName` Alignment (`@foodapp/db` & `@foodapp/backend`)

- **Considered Options:**
  - _Option A (Selected):_ Keep `Merchant` in Billing/Settlement & `LoyaltyIssuerScope` (industry-standard fintech accounting counterparty terminology), while standardizing foreign keys and public API parameters on `brandId` / `brandName`: rename `LoyaltyLedger.issuerMerchantId` -> `issuerBrandId` (in `011_orders_billing_loyalty.sql`, `migrations.bundle.sql`, `schema.generated.ts`, and `loyalty` context), rename `GetCustomerLoyaltyQuerySchema.merchantId` -> `brandId` (`GET /api/loyalty/me?scope=MERCHANT&brandId=...`), and rename `CreateBrandByAdminCommand.name` -> `brandName`. — **Pros:** 100% consistent `brandId` FK/API convention alongside industry-standard `Merchant` accounting terminology. | **Cons:** Updates `LoyaltyLedger` column name in `@foodapp/db` and requires regenerating `open-api.json` / frontend client.
  - _Option B:_ Keep `Merchant` in Billing/Settlement and keep `LoyaltyLedger.issuerMerchantId` in SQL, renaming only the public/CQRS parameters (`GetCustomerLoyaltyQuerySchema.merchantId` -> `brandId` and `CreateBrandByAdminCommand.name` -> `brandName`). — **Pros:** Standardizes the published OpenAPI `v1` surface without touching `LoyaltyLedger` SQL columns. | **Cons:** Leaves `issuerMerchantId` in `LoyaltyLedger` while `LoyaltyProgramPolicy` uses `brandId`.
  - _Option C:_ Keep `Merchant` in Billing/Settlement and leave `merchantId` / `issuerMerchantId` and `CreateBrandByAdminCommand.name` unchanged. — **Pros:** Zero diff in `loyalty` and `brand`. | **Cons:** Customer frontend must pass `merchantId` instead of `brandId` to `GET /api/loyalty/me`.

- **User Commentary & Trade-Off Evaluation:** User confirmed keeping `Merchant` for financial/accounting concepts while standardizing FKs and public API query/command fields on `brandId` / `brandName`.
- **Selected Implementation:**
  - Rename `issuerMerchantId` -> `issuerBrandId` in `packages/db/migrations/011_orders_billing_loyalty.sql`, `packages/db/generated/bundles/migrations.bundle.sql`, `packages/db/generated/schema.generated.ts`, and `apps/backend/src/loyalty/**` + `apps/backend/tests/unit/loyalty.maturation-governance.spec.ts`.
  - Rename `GetCustomerLoyaltyQuerySchema.merchantId` / `GetCustomerLoyaltyQuery.merchantId` -> `brandId` in `apps/backend/src/loyalty/{services/loyalty-schemas.ts,services/loyalty-controller.ts,application/queries.ts}`.
  - Rename `CreateBrandByAdminCommand.name` -> `brandName` in `apps/backend/src/brand/{application/admin-brand-commands.ts,services/brand-controller.ts}` and `apps/backend/tests/integration/admin-catalog-errorpaths.int.spec.ts`.

### Revision Q3. Remove Unnecessary `brandId` Inputs & Legacy Artifacts in `orders` (`@foodapp/backend`)

- **Considered Options:**
  - _Option A (Selected):_ Remove unnecessary `brandId` from POS order placement (`PlacePosOrderBodySchema.brandId`, `PlacePosOrderCommand.brandId`, and the `body.brandId` extraction in `OrderController.placeOrder`, deriving `brandId` solely from `BrandBranch`), remove the legacy non-event-sourced SQL fallback block in `OrderRepository.findById` (relying strictly on `eventStore.loadStream`), and standardize `OrderController.listOrders` missing-branch error to `403 MISSING_BRANCH`. — **Pros:** Eliminates redundant `brandId` inputs on single-branch order placement and removes dead legacy SQL rehydration code (`brandId: ''`) with zero structural refactoring. | **Cons:** Orders must always be persisted via `OrderAggregate` / `OrderRepository.save` (which all tests already do).
  - _Option B:_ Remove `brandId` from `PlacePosOrderBodySchema` / `PlacePosOrderCommand` / `OrderController.placeOrder` and standardize `403 MISSING_BRANCH`, while keeping `OrderRepository.findById` SQL fallback by resolving `brandId` from `BrandBranchTable`. — **Pros:** Removes redundant `brandId` from the public POS order schema while keeping SQL-only fallback rehydration safe. | **Cons:** Retains the legacy non-event-sourced SQL fallback branch in `OrderRepository.findById`.
  - _Option C:_ Keep `PlacePosOrderBodySchema.brandId` and `OrderRepository.findById` unchanged; only apply Revision Q1 (`BRANCH_ACCEPTED` / `STANDARD_BRANCH`). — **Pros:** Minimal diff. | **Cons:** Leaves redundant `brandId` on single-branch POS order placement and `brandId: ''` in `OrderRepository.findById`.

- **User Commentary & Trade-Off Evaluation:** User explicitly required removing unnecessary `brandId` fields and legacy artifacts from both schema and code rather than keeping fallback shims.
- **Selected Implementation:**
  - Remove `brandId` from `PlacePosOrderBodySchema` (`apps/backend/src/orders/services/order-schemas.ts`), `PlacePosOrderCommand` (`apps/backend/src/orders/application/pos-order-commands.ts`), and `OrderController.placeOrder` (`apps/backend/src/orders/services/order-controller.ts`).
  - Remove the dead legacy SQL fallback block from `OrderRepository.findById` (`apps/backend/src/orders/infrastructure/order-repository.ts`) so `findById` loads strictly from `eventStore.loadStream`.
  - Update `OrderController.listOrders` (`apps/backend/src/orders/services/order-controller.ts`) to return `403 MISSING_BRANCH` when `branchId` is absent.

### Revision Q4. Billing Route Path Alignment with `Merchant` Accounting Domain (`@foodapp/backend` & `@foodapp/frontend`)

- **Considered Options:**
  - _Option A (Selected):_ Use `merchant` / `merchants` as the Billing URL resource noun while keeping `brandId` as the canonical UUID parameter (`GET /api/billing/merchant` with optional `?brandId=...`, and `POST /api/billing/merchants/:brandId/settle`). — **Pros:** Aligns external Billing route nouns with `MerchantSettlement` & `SettleMerchant` while keeping `brandId` as the canonical UUID parameter across all APIs. | **Cons:** Noun (`merchants`) and param (`brandId`) differ slightly.
  - _Option B:_ Keep `GET /api/billing/brand` and `POST /api/billing/brands/:brandId/settle` from the intermediate diff. — **Pros:** Zero route path change from intermediate diff. | **Cons:** External settlement route says `/brands/:brandId/settle` while the command/table is `SettleMerchant` / `MerchantSettlement`.
  - _Option C:_ Use `merchant` / `merchants` with `:merchantId` in Billing routes (`GET /api/billing/merchant?merchantId=...` and `POST /api/billing/merchants/:merchantId/settle`). — **Pros:** 100% noun-to-param symmetry inside Billing. | **Cons:** Introduces `:merchantId` in published OpenAPI paths instead of `:brandId`.

- **User Commentary & Trade-Off Evaluation:** User selected Option A so Billing URL routes use the `merchant` / `merchants` accounting resource noun (`GET /api/billing/merchant` and `POST /api/billing/merchants/:brandId/settle`) while keeping `:brandId` as the UUID parameter.
- **Selected Implementation:**
  - Update `apps/backend/src/billing/services/{billing-routes.ts,billing-schemas.ts}` from `/brand` -> `/merchant` and `/brands/{brandId}/settle` -> `/merchants/{brandId}/settle`.
  - Update corresponding billing route tests (`apps/backend/tests/unit/shared.route-auth-guards.spec.ts`, `apps/backend/tests/integration/http.controllers-routes.int.spec.ts`, `apps/backend/tests/smoke/orders-billing-loyalty.smoke.test.ts`), export `open-api.json`, and regenerate `@foodapp/frontend` API client (`api:generate`).

### Revision Q5. Eliminating Legacy `TenantRole` & Clarifying Brand Default Fields (`@foodapp/db`, `@foodapp/backend` & `@foodapp/frontend`)

- **Considered Options:**
  - _Option A (Selected):_ Remove the legacy `"TenantRole"` enum (`'OWNER' | 'ADMIN' | 'MANAGER' | 'ORDER_TAKER'`) and `"BrandStaff"."role"` column completely (relying exclusively on normalized PBAC `roleId -> "StaffRole"."name"` and `permissions` in JWT/session claims, `PosStaffSessionClaims.roleName`), and rename `"Brand"."averagePrepTimeMinutes"` -> `"defaultPrepTimeMinutes"` while removing unused `"Brand"."postcodeSector"` (since every physical location already has `"BrandBranch"."postcodeSector"`). — **Pros:** Eliminates the last legacy pre-PBAC enum (`ORDER_TAKER`) and duplicate location column on `"Brand"` so every schema field has a single unambiguous owner. | **Cons:** Touches `003_tenants_and_pos_tables.sql`, `04_pbac_roles_staff.sql`, `packages/db/src/types.ts`, `iam` session claims (`role` -> `roleName`), and frontend `auth-store.ts`.
  - _Option B:_ Remove only the legacy `"TenantRole"` enum and `"BrandStaff"."role"` column (relying solely on `roleId -> "StaffRole"."name"`), while keeping `"Brand"."postcodeSector"` and `"Brand"."averagePrepTimeMinutes"` as-is. — **Pros:** Removes the legacy `ORDER_TAKER` enum without touching `"Brand"` columns. | **Cons:** Leaves `"Brand"."postcodeSector"` duplicated alongside `"BrandBranch"."postcodeSector"`.
  - _Option C:_ Keep `"TenantRole"` and `"Brand"` columns untouched for now and proceed with `Revision Q1`–`Q4` only. — **Pros:** Smaller diff in `iam`. | **Cons:** Retains the legacy `TenantRole` (`ORDER_TAKER`) artifact in the schema.

- **User Commentary & Trade-Off Evaluation:** User confirmed wiping all legacy artifacts with zero legacy shims retained and selected Option A.
- **Selected Implementation:**
  - **Layer 1 (`@foodapp/db`):**
    - In `packages/db/migrations/003_tenants_and_pos_tables.sql`: drop `CREATE TYPE "TenantRole"`, remove `"role" "TenantRole"` from `"BrandStaff"`, remove `"postcodeSector"` from `"Brand"`, and rename `"averagePrepTimeMinutes"` -> `"defaultPrepTimeMinutes"` on `"Brand"`.
    - In `packages/db/seeds/04_pbac_roles_staff.sql`: remove `"role"` column from `"BrandStaff"` seed insert.
    - In `packages/db/src/types.ts`: remove `TenantRole` type and `BrandStaff.role` property; update `Brand` interface (`defaultPrepTimeMinutes`, remove `postcodeSector`).
    - Regenerate `migrations.bundle.sql`, `seed.bundle.sql`, and `packages/db/generated/schema.generated.ts`.
  - **Layer 2 (`@foodapp/backend`):**
    - Replace `TenantRole` / `tenantRole` / `PosStaffSessionClaims.role` with `roleName: string` across `core/application/authorization.ts`, `core/services/auth-guards.ts`, `iam/domain/auth-actor.ts`, `iam/infrastructure/pos-token-service.ts`, `iam/services/{auth-middleware.ts,iam-schemas.ts}`, `iam/application/{pos-login-command.ts,branch-switch-command.ts,prototype-auth-staff-handlers.ts,brand-onboarding-handlers.ts,role-commands.ts,queries.ts}`, and unit/smoke tests (removing `mapRoleNameToLegacyEnum`).
    - Remove `postcodeSector` from `BrandTable` insert in `brand/application/brand-commands.ts` and `AdminBrandSummaryDto` in `brand/application/queries.ts`.
  - **Layer 3 (`@foodapp/frontend`):**
    - Regenerate OpenAPI types (`api:generate`) and replace any `staff.role` reference in `auth-store.ts` / POS components with `staff.roleName`.

### Revision Q6. Global Currency- & Region-Agnostic Naming + `paymentMethod` Unification (`@foodapp/db`, `@foodapp/backend` & `@foodapp/frontend`)

- **Considered Options:**
  - _Option A (Selected):_ Make all schema columns, DTOs, commands, events, port interfaces, and money helpers **currency- and region-agnostic** while keeping UK GBP runtime defaults (`GBP`, `20%` VAT) in configuration/seeds, and unify `paymentMode` -> `paymentMethod` across `orders` — strictly via renaming without structural refactoring. — **Pros:** Future-proofs the `v1` database and OpenAPI contract for global multi-currency/multi-region expansion with zero breaking renames later. | **Cons:** Touches ~20 files across `@foodapp/db`, `@foodapp/backend`, and `@foodapp/frontend`.
  - _Option B:_ Drop `*Gbp` suffixes and unify `paymentMode` -> `paymentMethod` only, keeping `DiscoverUkDishes*`, `UkStandardVatStrategy`, and `IpGeoLocationDto` names as-is. — **Pros:** Cleans external JSON/SQL monetary field names while minimizing internal class renames. | **Cons:** Leaves `Uk*` / `'United Kingdom'` literals in schemas and classes.
  - _Option C:_ Unify `paymentMode` -> `paymentMethod` and `tipAmount` -> `tipAmountGbp` only, keeping `*Gbp` and `Uk*` names across the codebase. — **Pros:** Smallest diff. | **Cons:** Locks `Gbp` and `Uk` into the `v1` SQL schema and OpenAPI specification.

- **User Commentary & Trade-Off Evaluation:** User noted that while the initial audience is UK, the platform goal is global, instructed to remove hardcoded `Uk` / `Gbp` coupling from artifact names and schemas, and reiterated that this task is strictly for renaming with **no refactoring needed**.
- **Selected Implementation:**
  - **Layer 1 (`@foodapp/db`):**
    - Drop `Gbp` suffixes in SQL migrations/bundles/generated schema (`011_orders_billing_loyalty.sql`, `migrations.bundle.sql`, `schema.generated.ts`, `types.ts`): `"maxReceivableCreditLimitGbp"` -> `"maxReceivableCreditLimit"`, `"loyaltyDiscountGbp"` -> `"loyaltyDiscount"`, `"grossOnlinePayableGbp"` -> `"grossOnlinePayable"`, `"cashCommissionReceivableGbp"` -> `"cashCommissionReceivable"`, `"loyaltyFeeOffsetGbp"` -> `"loyaltyFeeOffset"`, `"commissionVatGbp"` -> `"commissionVat"`, `"netPayoutGbp"` -> `"netPayout"`.
  - **Layer 2 (`@foodapp/backend`):**
    - Drop `*Gbp` suffixes across `orders`, `billing`, and `loyalty` DTOs, commands, events, and aggregates (`subtotal`, `vatTotal`, `deliveryFee`, `promoDiscount`, `loyaltyDiscount`, `tipAmount`, `totalAmount`, `finalTotal`, `amount`, `refundAmount`, `commissionFee`, `commissionVat`, `grossTotal`, `maxOffset`, `offset`, `netPayout`, `maxReceivableCreditLimit`, `currencyPerPoint`, `pointsPerCurrencyUnit`), and rename `roundGbp` / `formatGbp` -> `roundMoney` / `formatMoney` in `core/domain/money.ts`.
    - Remove hardcoded `Uk` / `UK` regional coupling:
      - `DiscoverUkDishesQuery` / `DiscoverUkDishesHandler` / `DiscoverUkDishesResultDto` / `discoverUkDishesRoute` -> `DiscoverDishesQuery` / `DiscoverDishesHandler` / `DiscoverDishesResultDto` / `discoverDishesRoute`.
      - `UkStandardVatStrategy` / `UkVatBreakdown` / `'UK_STANDARD_20'` / `'UK_OUTPUT_VAT_PAYABLE'` -> `StandardVatStrategy` / `TaxBreakdown` / `'STANDARD_VAT_20'` / `'OUTPUT_VAT_PAYABLE'`.
      - `IpGeoLocationDto.country: string` (instead of literal `'United Kingdom'`) and `source: 'IP_HEADER' | 'DEFAULT_FALLBACK'` (renaming `UK_DEFAULT` -> `DEFAULT_FALLBACK` and `UK_CITY_DEFAULTS` -> `DEFAULT_CITY_PRESETS` in `iam/application/customer-preferences-handlers.ts` & `iam-schemas.ts`).
      - Payment ports (`OrderChargeRequest.currency: string` and `GatewayChargeRequest.currency: string` instead of literal `'GBP'`, passing `'GBP'` at runtime call sites) and `SimulatedUkCourierAdapter` -> `SimulatedCourierAdapter`.
    - Unify `paymentMode` -> `paymentMethod` across `orders` (`CheckoutOrderBodySchema`, `CheckoutOrderCommand`, `OrderPlacedPayload`, `OrderSettledPayload`, `OrderSettlementFinancialsRequestedPayload`, `OrderAggregate`).
  - **Layer 3 (`@foodapp/frontend`):**
    - Regenerate OpenAPI types (`api:generate`) and update references to renamed fields (`paymentMethod`, `subtotal`, `vatTotal`, `deliveryFee`, `promoDiscount`, `loyaltyDiscount`, `totalAmount`, `netPayout`, etc.).

## 3. System Impact & Architectural Consequences

- **Functional Delta:**
  - **Unified Ubiquitous Language (`Brand` / `BrandBranch` / `BrandStaff` / `BrandLayout`):** Aligned PostgreSQL schema, domain aggregates, authorization policies, OpenAPI contracts, and frontend stores/UI around `Brand` and `brandId`, replacing all legacy `Restaurant*` and `restaurantId` identifiers while preserving `Brand.handle` (`brandHandle`) for storefront routing and POS login.
  - **Accurate Branch-Actor & PBAC Semantics:** Corrected order workflow enums (`BRANCH_ACCEPTED`, `STANDARD_BRANCH`), eliminated the redundant legacy `TenantRole` (`ORDER_TAKER`) enum in favor of dynamic PBAC `StaffRole` (`roleName` + `permissions`), removed duplicate `Brand.postcodeSector` and redundant `PlacePosOrderBody.brandId` inputs, and aligned `LoyaltyLedger.issuerBrandId` and `GET /api/loyalty/me?brandId=...` across bounded contexts.
  - **Currency- & Region-Agnostic Contracts:** Removed `*Gbp` suffixes and `Uk*` class/schema coupling across SQL columns, monetary helpers (`roundMoney` / `formatMoney`), territorial tax strategies (`StandardVatStrategy` / `OUTPUT_VAT_PAYABLE`), cross-brand discovery (`DiscoverDishes*`), IP geo resolution (`DEFAULT_FALLBACK`), payment/courier adapters (`SimulatedCourierAdapter`), and frontend OpenAPI clients while preserving UK runtime defaults (`GBP`, `20%` sample VAT) for the prototype.
  - **Standardized HTTP Surface & Session Storage Keys:** Standardized Billing endpoints on `GET /api/billing/merchant` and `POST /api/billing/merchants/:brandId/settle`, unified `paymentMode` -> `paymentMethod` across all order flows, fixed SSE stream guard middleware registration (`routes.use('/:id/stream', ...)`), and rotated frontend storage keys to prevent stale pre-rename session collisions.

- **Scalability, Performance & Operational Trade-offs:**
  - **Clean Contract Baseline:** Eliminating `Restaurant*`, `*Gbp`, `Uk*`, and legacy `TenantRole` shims now avoids maintaining dual-schema translation layers or breaking POS/mobile clients during future international expansion.
  - **Strict Event-Sourced Hydration:** Removing the non-event-sourced SQL fallback in `OrderRepository.findById` simplifies order rehydration and enforces a single write path (`OrderAggregate` -> `DomainEventStore`), with the operational caveat that any manual database seed or test fixture creating orders must append `OrderPlaced` events rather than inserting bare `"Order"` rows.
  - **Multi-Currency Extension Path:** While schema columns and DTOs are now currency-neutral, `Brand` and `Order` still default to single-currency `GBP` settlement at runtime; onboarding additional regions will require adding explicit immutable `countryCode` and `currencyCode` columns on `Brand` and `Order` in a future multi-region ADR.
  - **Client Session Cutover:** Rotating browser/Capacitor persistence keys ensures clean deserialization of `brandId` and `roleName` claims without legacy fallback branching, requiring existing dev sessions to perform a one-time re-login after `pn db:reset`.
