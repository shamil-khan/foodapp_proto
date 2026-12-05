# ADR-019: Microservice-Ready Modular DI & Zero-Cross-Context Isolation

- **Status:** Implemented & Verified
- **Packages:** `@foodapp/backend`

## 1. Problem Statement & Architectural Goal

- `apps/backend/src/container.ts` had grown into a ~1,812-line composition root monolith mixing core infrastructure tokens, all 7 bounded context DI graphs (`brand`, `iam`, `support`, `catalog`, `loyalty`, `billing`, `orders`), command/query bus registration, HTTP controllers, and manual `ScopeServices` type declarations.
- Additionally, `support` imported `SupportAccessPort` from `@/iam/application/support-access-port` while `iam` middleware called `supportAccessPort` and mutated `request.supportGrant`, creating bidirectional coupling between `iam` and `support`, and `billing`/`loyalty` closed over `createChildScope` directly inside `container.ts`.
- **Goal:** Decompose `container.ts` into self-contained, microservice-ready bounded context modules (`src/<context>/di/<context>-module.ts`) backed by a shared `core` DI foundation (`src/core/di/core-container.ts`), eliminate all cross-context imports (enforced via an automated Vitest architectural boundary check), and allow any bounded context to be mounted in the modular monolith or extracted into a standalone microservice with minimal friction.

## 2. Architectural Decisions (Q&A)

### Q1. Where should each bounded context's DI module, tokens, and controller registration live?

- **Considered Options:**
  - _Option A (Selected):_ Context-Owned `di/` Subfolder (`src/<context>/di/<context>-module.ts`) + Thin `src/container.ts` Orchestrator — **Pros:** True horizontal isolation per vertical slice; adding/updating handlers or controllers never modifies `container.ts` or sibling contexts; automatic `ScopeServices` derivation via `Container.Resolve<Container<RootContainerDeps>>`; cleanly separates `domain`, `application`, `infrastructure`, `services`, and `di`. | **Cons:** Adds one `di/<context>-module.ts` file per context (8 new module files total including `core-container.ts`).
  - _Option B:_ Services-Colocated Module (`src/<context>/services/<context>-module.ts`) — **Pros:** Keeps files strictly inside `{domain,application,infrastructure,services}` without adding a `di/` directory. | **Cons:** Mixes HTTP transport schemas/routes with DI composition and crowds `services/` in larger contexts like `iam` and `orders`.
  - _Option C:_ Barrel-Exported Module + Token Split (`src/<context>/di/tokens.ts` + `src/<context>/di/module.ts` + `index.ts`) — **Pros:** Separates token constants from container registration. | **Cons:** Over-fragmented (~16 new files) because `@inferdi/inferdi` uses string literal tokens (`as const`) without circular runtime references.
  - _Option D:_ Keep Controllers in `rootContainer`, Extract Only Domain/Application Modules — **Pros:** Preserves the exact two-stage `domainContainer` -> `rootContainer` split. | **Cons:** Still requires editing `src/container.ts` whenever a context or controller constructor changes.

- **User Commentary & Trade-Off Evaluation:** User selected Option A with an explicit focus on future microservice extraction. Keeping each bounded context's tokens, handlers, repositories, saga subscribers, and HTTP controller encapsulated inside `src/<context>/di/<context>-module.ts` ensures each context folder is a self-contained deployment candidate.
- **Selected Implementation:**
  - `apps/backend/src/core/di/core-container.ts` defines `CORE_TOKENS`, `CoreDeps`, `CoreWithBusDeps`, `coreContainer`, `BoundedContextBuilder`, `defineBoundedContext`, and a late-bound `ChildScopeFactory` bound to `CORE_TOKENS.SCOPE_FACTORY`.
  - Each context defines `apps/backend/src/<context>/di/<context>-module.ts` exporting `<CONTEXT>_TOKENS`, `<Context>Provides`, `<Context>Resolved`, and `<context>Module` (typed against `CoreWithBusDeps` so controllers inject `COMMAND_BUS` and `QUERY_BUS` directly inside their own context module).
  - `apps/backend/src/container.ts` remains a thin composition root (~229 lines with onboarding guide) that composes `BOUNDED_CONTEXTS`, registers `COMMAND_BUS` and `QUERY_BUS`, derives `ScopeServices` automatically via `Container.Resolve<Container<RootContainerDeps>>`, binds `setChildScopeFactory`, and registers domain event subscribers.

### Q2. How should each bounded context expose its HTTP routes, support elevation, and `ScopedFactory` with zero cross-context imports?

- **Considered Options:**
  - _Option A (Selected):_ Support-Owned Elevation Middleware (`supportElevationMiddleware`) + Composable Core `AuthPolicy` Guards + Explicit `app.ts` Route Registration — **Pros:** Zero cross-context imports anywhere in `src/<context>/**` or `src/core/**` (enforced by automated test); `SupportTicketGrant` stays completely inside `support` rather than leaking into `core` or `iam`; `app.ts` retains explicit, readable route prefix registrations (`/api`, `/api/pos/support-tickets`, `/api/brands`, etc.) with zero breaking API changes. | **Cons:** Requires mounting `supportElevationMiddleware()` on `/api/*` after `createInitDiScope(rootContainer)`.
  - _Option B:_ Move `SupportAccessPort` into `core/application/` and keep `requireTenantOrSupportTicket` in `iam` — **Pros:** Smaller diff on route guards. | **Cons:** Leaks `support`-specific ticket concepts into `core/application/authorization.ts`.
  - _Option C:_ Pure DI Refactor Only (Keep `SupportAccessPort` in `iam` and `app.ts` Unchanged) — **Pros:** Smallest diff. | **Cons:** Preserves a `support -> iam` cross-context import that violates strict bounded-context isolation.

- **User Commentary & Trade-Off Evaluation:** During implementation, the user refined the design to keep `app.ts` route mounting explicit (manual `app.route(...)` registrations for instant route visibility) while decoupling `iam`, `core`, and `support` cleanly via `supportElevationMiddleware` + `AuthPolicy.tenantOrElevatedPermission(...)`.
- **Selected Implementation:**
  - Keep `SupportAccessPort` as an inbound hexagonal port inside `apps/backend/src/support/application/support-access-port.ts` (implemented by `SupportTicketRepository`) and remove `apps/backend/src/iam/application/support-access-port.ts`.
  - Add `supportElevationMiddleware()` in `apps/backend/src/support/application/support-elevation-middleware.ts`, mounted on `/api/*` in `apps/backend/src/app.ts` immediately after `createInitDiScope(rootContainer)`. When `PLATFORM_STAFF` presents `X-Support-Ticket-Id`, it validates and audits the ticket and populates `request.restaurantId`, optional `request.branchId`, and `grant.scopePermission` on the request-scoped `RequestContext`.
  - Replace procedural auth middlewares in `iam/services/auth-middleware.ts` with composable `AuthPolicy` guards (`customer`, `platformStaff`, `posStaff`, `permission`, `anyPermission`, `tenantOrElevatedPermission`) in `apps/backend/src/core/services/auth-guards.ts`.
  - Add `tests/unit/architecture.context-isolation.spec.ts` to fail CI if any file under `src/core/` or `src/<context>/` imports from `@/<other-context>/`.
## 3. Implementation Additions & Finalized Architecture Details

- **Backend Bounded Contexts Impacted:** `core`, `brand`, `iam`, `support`, `catalog`, `loyalty`, `billing`, `orders` (strictly zero cross-context imports)
- **Frontend Modules Impacted:** `none`
- **Packages Added:** `None`
- **Core DI & Authorization Foundation (`src/core/`):**
  - `apps/backend/src/core/di/core-container.ts` — defines `CORE_TOKENS`, `CoreDeps`, `CoreWithBusDeps`, `coreContainer`, late-bound `ChildScopeFactory` (`SCOPE_FACTORY`), `BoundedContextBuilder`, and `defineBoundedContext`.
  - `apps/backend/src/core/services/auth-guards.ts` — implements composable `AccessGuardPolicy` specifications and the `AuthPolicy` factory (`customer`, `platformStaff`, `posStaff`, `permission`, `anyPermission`, `tenantOrElevatedPermission`, `.and()`, `.or()`).
  - `apps/backend/src/core/application/authorization.ts` & `apps/backend/src/core/infrastructure/scoped-repository.ts` — unified `SameRestaurantSpec`, `SameBranchSpec`, `AuthorizationPolicy`, and `ScopedRepository` to evaluate elevated `PLATFORM_STAFF` sessions via `request.restaurantId` / `request.branchId` without `support`-specific fields on `RequestContext`.
  - `apps/backend/src/core/application/scoped-factory.ts` — standardized `ScopedServiceHandle<TService>` and `ScopedFactory<TService>` for isolated background event scopes.
- **Bounded Context DI Modules & Support Elevation (`src/<context>/`):**
  - `apps/backend/src/brand/di/brand-module.ts` — encapsulates `BRAND_TOKENS`, `BrandProvides`, `BrandResolved`, `BrandController`, and `BrandOnboardingSaga` subscriptions.
  - `apps/backend/src/iam/di/iam-module.ts` & `apps/backend/src/iam/services/auth-middleware.ts` — encapsulates `IAM_TOKENS`, `IamProvides`, `IamResolved`, `IamController`, and isolates `auth-middleware.ts` to `createInitDiScope(rootContainer)`.
  - `apps/backend/src/support/di/support-module.ts`, `apps/backend/src/support/application/support-access-port.ts`, & `apps/backend/src/support/application/support-elevation-middleware.ts` — encapsulates `SUPPORT_TOKENS`, `SupportController`, the `SupportAccessPort` inbound contract (`SupportTicketGrant`), and `supportElevationMiddleware()`.
  - `apps/backend/src/catalog/di/catalog-module.ts` — encapsulates `CATALOG_TOKENS`, `CatalogProvides`, `CatalogResolved`, `CatalogController`, and catalog onboarding/sync subscribers.
  - `apps/backend/src/loyalty/di/loyalty-module.ts` — encapsulates `LOYALTY_TOKENS`, `LoyaltyProvides`, `LoyaltyResolved`, `LoyaltyController`, and `CORE_TOKENS.SCOPE_FACTORY`-backed `LoyaltySettlementService` factory.
  - `apps/backend/src/billing/di/billing-module.ts` — encapsulates `BILLING_TOKENS`, `BillingProvides`, `BillingResolved`, `BillingController`, and `CORE_TOKENS.SCOPE_FACTORY`-backed `BillingSettlementService` factory.
  - `apps/backend/src/orders/di/orders-module.ts` — encapsulates `ORDERS_TOKENS`, `OrdersProvides`, `OrdersResolved`, `OrderController`, and `OrderSettlementSaga` / `OrderCheckoutSaga` subscribers.
- **Composition Root, App Wiring & Architectural Verification:**
  - `apps/backend/src/container.ts` — composes `coreContainer` with `BOUNDED_CONTEXTS`, registers request-scoped `COMMAND_BUS` and `QUERY_BUS`, derives `ScopeServices` automatically via `Container.Resolve<Container<RootContainerDeps>>`, binds `setChildScopeFactory`, and registers domain event subscribers once via `bootScope`.
  - `apps/backend/src/app.ts` — mounts `createInitDiScope(rootContainer)` and `supportElevationMiddleware()` on `/api/*` while keeping explicit `app.route(...)` registrations and identical OpenAPI/REST paths.
  - `apps/backend/tests/unit/architecture.context-isolation.spec.ts` & `apps/backend/tests/unit/shared.route-auth-guards.spec.ts` — enforces zero cross-context imports across `src/{core,brand,iam,support,catalog,loyalty,billing,orders}`, verifies DI resolution for all 7 contexts, and validates fail-fast 401/403 route guards and `AuthPolicy` combinators across all 34 test files (`101` tests, `>80%` statement coverage).

## System Impact & Architectural Consequences

- **Functional Delta:**
  - Decomposed the backend DI graph into 7 strictly isolated bounded context modules (`brand`, `iam`, `support`, `catalog`, `loyalty`, `billing`, `orders`) composed over a shared `core` DI foundation, with zero changes to external REST/OpenAPI paths, HTTP status codes, or payload contracts.
  - Replaced cross-context `iam -> support` ticket coupling with request-scoped JIT elevation (`supportElevationMiddleware`) paired with composable `AuthPolicy.tenantOrElevatedPermission` route policies so elevated `PLATFORM_STAFF` sessions and `POS_STAFF` actors share uniform tenant/branch authorization across HTTP, CQRS, and repository layers.
  - Added automated architectural boundary enforcement (`architecture.context-isolation.spec.ts`) preventing regressions into cross-bounded-context imports.
- **Scalability, Performance & Operational Trade-offs:**
  - **Zero Runtime Overhead:** All DI module composition (`coreContainer.use(...)`) executes once at process startup; per-request `rootContainer.createScope(...)` overhead is unchanged, and `supportElevationMiddleware` performs an immediate `O(1)` header/actor check before executing any database query.
  - **Microservice Extraction Readiness:** Any bounded context (`billing`, `orders`, `catalog`, `loyalty`, `support`) can now be deployed as a standalone Hono service by mounting its `<context>Module` onto `coreContainer` and swapping `InMemoryEventBus` / `supportElevationMiddleware` for a message broker and API Gateway `ext_authz` claim injection, with zero internal code rewrites.
  - **Trade-Offs:** Each bounded context maintains its own local token map and `Provides`/`Resolved` type aliases (`~15–30` lines of type boilerplate per module) in exchange for compile-time verification and zero central `container.ts` merge conflicts.
