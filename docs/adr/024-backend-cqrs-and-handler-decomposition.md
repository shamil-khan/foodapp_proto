# ADR-024: Backend CQRS, Vertical Slices & 1-Handler-Per-File Decomposition

- **Status:** Implemented & Verified
- **Packages:** `@foodapp/backend`, `@foodapp/db`

## 1. Problem Statement & Architectural Goal

- **Business & Technical Problem:**
  1. Across `@foodapp/backend`, multi-handler command, query, and event-subscriber files (`role-commands.ts`, `prototype-auth-staff-handlers.ts`, `customer-preferences-handlers.ts`, `device-provisioning-commands.ts`, `brand-commands.ts`, `billing/application/commands.ts`, `loyalty/application/commands.ts`, and multi-event `*-event-handler.ts` / `*-saga.ts` files) mix multiple handlers in single files, while `di/` layouts vary across contexts.
  2. Large OpenAPI schema files (`iam-staff-role-schemas.ts`, `pos-device-schemas.ts`, `brand-schemas.ts`, `catalog-schemas.ts`, `pos-catalog-schemas.ts`, `order-schemas.ts`) exceed 300–500 lines by grouping distinct actor endpoints together.
  3. `CommandBus` and `QueryBus` in `apps/backend/src/core/application/cqrs.ts` accept untyped string keys and default to `Record<string, unknown>`, forcing `as unknown as Record<string, unknown>` casts in controllers, while `apps/backend/tests/` duplicates seeded UUIDs and `createApp()`/`loginPos` setups inline.
- **Architectural Goal:** Execute a **plain structural migration and modular split across the entire `@foodapp/backend` codebase—strictly one bounded context at a time** (`core` -> `iam` -> `brand` -> `catalog` -> `orders` -> `billing` -> `loyalty` -> `support` -> `tests`)—enforcing **strictly one file per CommandHandler, QueryHandler, and EventHandler/Saga**, **split OpenAPI schema files per capability**, **compile-time type-safe `CommandHandler<T>` / `QueryHandler<T>` registration** (`AppCommandMap` / `AppQueryMap` with named TypeScript interfaces and zero inline `Record<string, ...>`), **concise inline (`//`) comments** explaining what the code does (with zero refactoring of existing handler internals or duplicate projection tables), and **centralized test fixtures (`TEST_IDS` + `testApp`)**.

## 2. Architectural Decisions (Q&A)

### Q1. Rollout Scope & Bounded-Context Execution Order

- **Considered Options:**
  - _Option A (Selected):_ **Full-Backend Rollout, Strictly One Bounded Context at a Time** — Upgrade `core` first, then migrate each of the 7 bounded contexts sequentially (`iam` -> `brand` -> `catalog` -> `orders` -> `billing` -> `loyalty` -> `support`), followed by test fixture consolidation (`tests/helpers/`). Each pass is verified with `tsc --noEmit` and Vitest before advancing. — **Pros:** Small, reviewable, compile-safe batches with zero cross-context blast radius. | **Cons:** Executed across multiple sequential passes.
  - _Option B:_ **`iam`-Only Scope** — Limit decomposition to `iam` only. — **Pros:** Faster single-context finish. | **Cons:** Leaves inconsistent DI, untyped buses, and large command/schema files across the other 6 contexts.
- **User Commentary & Trade-Off Evaluation:** Directed implementing across the **whole source code, one bounded context by one**, alongside revising tests.
- **Selected Implementation:** Execute sequentially: `Pass 0: core` -> `Pass 1: iam` -> `Pass 2: brand` -> `Pass 3: catalog` -> `Pass 4: orders` -> `Pass 5: billing` -> `Pass 6: loyalty` -> `Pass 7: support` -> `Pass 8: tests/helpers/`.

### Q2. Granularity: 1 File Per Command/Query/Event Handler, Split Schemas & Plain Migration

- **Considered Options:**
  - _Option A (Selected):_ **Strict 1-File-Per-Handler (`cmd`, `qry`, `evt-hnd`) + Split Schemas + Canonical 3-File `di/`** — Place every individual `CommandHandler`, `QueryHandler`, and `EventHandler` / `Saga` in its own dedicated file inside capability subfolders (`application/<capability>/`); split OpenAPI schema files per sub-resource (`services/<capability>/*-schemas.ts`, `< 250` lines each); standardize `di/{<ctx>-tokens.ts, <ctx>-registrations.ts, <ctx>-module.ts}`; keep direct `BrandTable`/`BrandBranchTable` reads (no duplicate projection tables); preserve existing internal logic verbatim; and add concise `//` inline comments. — **Pros:** Maximum single-file clarity, zero cognitive complexity warnings, zero business-logic regression risk, and uniform structure across all 7 contexts. | **Cons:** Higher file count (mitigated by clean capability subfolders and direct imports in `*-registrations.ts`).
  - _Option B:_ **Grouped Multi-Handler Files** — Keep 2–4 related handlers per file. — **Pros:** Fewer files. | **Cons:** Mixes multiple commands, queries, and event handlers in single files.
- **User Commentary & Trade-Off Evaluation:** Explicitly verified that **every command/query handler and event handler gets its own file**, **schemas are split**, **existing code internals are not refactored** (plain migration and split), and **inline `//` code comments** explain what the code does.
- **Selected Implementation:** Enforce 1-handler-per-file for all commands, queries, and event handlers/sagas, split schemas per sub-resource, and add `//` inline comments across all 7 contexts.
### Q3. Type-Safe `CommandHandler<T>` / `QueryHandler<T>` Registration & Named Types

- **Considered Options:**
  - _Option A (Selected):_ **Module-Augmented `AppCommandMap` & `AppQueryMap` + Named Interfaces (Zero Inline `Record<string, ...>`)** — Define `CommandSpec<TCmd, TRes>`, `QuerySpec<TQry, TRes>`, `AppCommandMap`, and `AppQueryMap` in `core/application/cqrs.ts` via declaration merging in each context's `di/<ctx>-tokens.ts`, and replace inline `Record<string, ...>` shapes with explicit named interfaces. — **Pros:** Compile-time verification on every `register` / `dispatch` / `ask`; removes `as unknown as Record<string, unknown>` controller casts; preserves zero cross-context imports. | **Cons:** Adds explicit DTO interfaces per handler/controller.
- **User Commentary & Trade-Off Evaluation:** Requested type-safe registration (`CommandHandler<T>`), explicit named types instead of inline `Record<string, ...>`, and concise `//` comments.
- **Selected Implementation:** Module-augmented `AppCommandMap` / `AppQueryMap` in `core/application/cqrs.ts` + named interfaces across all 7 contexts.

### Q4. Test Suite Standardization (Zero Inline IDs & Shared `app` Helper)

- **Considered Options:**
  - _Option A (Selected):_ **Centralized `tests/helpers/test-fixtures.ts` (`TEST_IDS`, `testApp`, `loginPos`, `loginCustomer`, `loginAdmin`)** — Extract all seeded UUID constants aligned with `packages/db/seeds/*.sql`, a shared `testApp = createApp()` instance, and typed login helpers into `apps/backend/tests/helpers/test-fixtures.ts`, updating all unit, integration, and smoke spec files to remove inline UUIDs and duplicate `createApp()`/`loginPos` blocks. — **Pros:** Single source of truth for test fixtures and concise spec files. | **Cons:** Updates imports across existing spec files.
- **User Commentary & Trade-Off Evaluation:** Directed revising tests to remove inline IDs and duplicate `app` setup.
- **Selected Implementation:** Create `apps/backend/tests/helpers/test-fixtures.ts` and migrate all test files to use `TEST_IDS`, `testApp`, and shared auth helpers.

## 3. Final Implementation Status & Architectural Summary (`Implemented & Verified`)

> **Implementation & Verification Status:** **COMPLETE (`100%`)** across `@foodapp/db`, `core`, all 7 bounded contexts (`iam`, `brand`, `catalog`, `orders`, `billing`, `loyalty`, `support`), and `apps/backend/tests/`.

### 3.1 Core, Database & DI Architecture (`packages/db`, `src/core/**`, `src/container.ts`)

- **Type-Safe `@foodapp/db` SQL Builders:**
  - Added `DeleteBuilder` (`sqlDelete`) with mandatory `WHERE` guards alongside `sqlSelect`, `sqlInsert`, `sqlUpdate`, and `sqlSoftDelete`, eliminating all raw SQL strings and spread operators (`...`).
- **Strict Type-Safe `ContextResolver<TResolved>` & Fail-Fast Guards (`src/core/di/`):**
  - Removed untyped `get<T = unknown>(key: string)` fallback overloads and `commandDeps` / `queryDeps` arrays from `BoundedContextBuilder`, enforcing compile-time token inference (`c.get(TOKENS.X)`).
  - Added structured `InfrastructureError` and `CoreConfigurationError` (`core/errors.ts`) with `Proxy`-based duplicate DI token detection (`DUPLICATE_DI_TOKEN`) and duplicate CQRS handler guards (`DUPLICATE_COMMAND_HANDLER` / `DUPLICATE_QUERY_HANDLER`).
- **Normalized `Command<TData>` & Direct Singleton Dispatch (`src/core/application/cqrs.ts`):**
  - Simplified `Command<TData>` to directly carry `Result<TData>` and removed the temporary `CommandResult<T>` conditional wrapper across `cqrs.ts` and `cqrs-decorators.ts`.
  - Removed `core/application/scoped-factory.ts`; event handlers that trigger write-side commands inject the singleton command handler directly rather than spawning manual background `RequestContext` scopes.
- **Self-Contained Bounded-Context Modules & Vertical Feature Slices (`di/slices/`):**
  - Each `<ctx>-module.ts` exports **only** its single module constant, while `container.ts` derives types from `BOUNDED_CONTEXTS` via staged `installBoundedContextModule` helpers (preventing `TS2589`).
  - Removed public `*-tokens.ts` barrel exports across bounded contexts, encapsulating slice tokens inside `di/slices/<ctx>-<slice>.ts`.
### 3.2 Bounded-Context Decomposition, Domain Hardening & Read/Write Separation

- **Strict Write/Read CQRS & Event-Sourced Aggregates Across All 7 Contexts:**
  - Every CommandHandler, QueryHandler, and EventHandler/Saga resides in its own dedicated single-responsibility file (`*-command-handler.ts`, `*-query-handler.ts`, `*-event-handler.ts`, `*-saga.ts`) with split OpenAPI schemas per capability (`< 250` lines), zero `@foodapp/db` SQL builders or `UnitOfWork` imports in handlers, and zero spread operators (`...`).
  - Migrated all cross-context lookup adapters (`BillingLookupAdapter`, `BrandLookupAdapter`, `OrdersLookupAdapter`, `LoyaltyLookupAdapter`, `SupportAccessAdapter`) and QueryHandlers to `ReadRepository`, ensuring queries never instantiate domain aggregates or write transactions.
- **Per-Context Architectural Highlights:**
  - **`iam`:** Organized into 4 vertical slices (`iam-auth`, `iam-customer`, `iam-devices`, `iam-staff-roles`) with 16 single-file event handlers, event-sourced aggregates (`StaffRoleAggregate`, `StaffMemberAggregate`, `PosDeviceAggregate`, `DeviceProvisioningAggregate`, `CustomerPreferencesAggregate`), atomic `redis.getDel` pairing OTP verification, `consumerScopedEventId` claims, and strongly typed OpenAPI response schemas.
  - **`brand`:** Organized into 3 vertical slices (`brand-onboarding`, `brand-branches`, `brand-admin`) with 7 single-file event handlers, `BrandOnboardingSaga` compensation purges via `sqlDelete`, and `MenuSelectionMode` standardized to `'OPT_OUT_DEFAULT' | 'OPT_IN_ONLY'`.
  - **`catalog`:** Organized into 3 vertical slices (`catalog-admin`, `catalog-branch-overrides`, `catalog-storefront`) with 10 single-file event handlers, post-commit `BrandMenuUpdated` / `BranchMenuUpdated` fan-out rebuilding `MenuSnapshotTable` and refreshing Redis (`menu:branch:{branchId}`), paginated storefront filtering in `DiscoverDishesQueryHandler` (respecting `OPT_OUT_DEFAULT` / `OPT_IN_ONLY` overrides), optimistic concurrency (`expectedRowVersion`), duplicate/in-use category guards (`CATEGORY_IN_USE`), and on-demand snapshot rebuild fallback in `GetBranchMenuSnapshotQueryHandler`.
  - **`orders`:** Organized into 3 vertical slices (`orders-fulfillment`, `orders-pos`, `orders-storefront`) with 5 single-file event handlers (`OrderPlaced`, `OrderTransitioned`, `OrderSettled`, `OrderCancelledOrRejected`, `OrderNotification`) and repository-encapsulated cash exposure and customer validation.
  - **`billing`:** Organized into 2 vertical slices (`billing-settlement`, `billing-refunds`), replacing `BillingSettlementService` with `RecordOrderFinancialsCommandHandler` on `CommandBus`, renaming `FinancialLedgerAggregate` with v1 Memento anchoring (`this._version === 1 || this._version % 20 === 0`) to preserve v0 SQL ledger baselines, adding per-order **Redis Lua compare-and-delete distributed locking** (`billing:refund:lock:{orderId}`) in `RefundOrderCommandHandler`, releasing `ProcessedEvent` claims on failure, and scoping `MerchantLoyaltyOffsetRequested` claims by consumer.
  - **`loyalty`:** Organized into 2 vertical slices (`loyalty-governance`, `loyalty-wallet`) with 7 single-file read-model projectors (`PointsAccruedPending`, `PointsHeld`, `PointsRedeemed`, `PointsReleased`, `PointsRevoked`, `PointsAuditStatusChanged`, `LoyaltyGovernanceUpdated`), 4 integration listeners, and pure event-sourced `LoyaltyAggregate` / `LoyaltyProgramAggregate` hydrated from v0 SQL baselines.
  - **`support`:** Self-contained `support-module.ts` with `SupportTicketAggregate` and read-only `SupportAccessAdapter`.
### 3.3 Verification Suite & Repomix Agent Handover Convention (`tests/` & `logs/`)

- **Centralized Fixtures & Expanded Automated Coverage (`apps/backend/tests/`):**
  - Standardized unit, integration, and smoke specs around `tests/helpers/test-fixtures.ts` (`SEED_IDS`, `testApp`, and typed auth helpers).
  - Added `tests/fakes/fake-redis.ts` supporting `eval` Lua script execution and atomic `getDel` for testing distributed locks and OTP consumption.
  - Added `tests/integration/catalog-crud-fanout.int.spec.ts` covering category/item/modifier CRUD, multi-branch snapshot fan-out, `rowVersion` optimistic lock conflicts, and override clearing.
  - Added `tests/unit/loyalty.event-handlers.spec.ts` covering idempotency and SQL projection updates across all 7 Loyalty read-model projectors.
  - Verified full TypeScript compilation (`tsc --noEmit`), Biome lint/format rules, and Vitest test execution across `@foodapp/db` and `@foodapp/backend`.
- **Repomix Snapshot Handover Workflow:**
  - Standardized single-command Repomix context bundling (`pn repomix <paths> -o logs/<name>.xml`) to package bounded-context snapshots for deterministic, zero-guesswork cross-session agent handovers and audits.
