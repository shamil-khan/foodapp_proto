# FoodApp (`fapp`) — Ubiquitous Language & Data Dictionary

> **Enforcement:** Enforced automatically in `@foodapp/backend` via `tests/unit/architecture.context-isolation.spec.ts` (`STRICT_LANGUAGE_CONTEXTS`) and `docs/uprotocol.md` / `docs/be-protocol.md`. Never introduce banned legacy words (`Governance`, `Tenant`, standalone `OWNER`, `GUARDRAILED`, `ROUTINE`, `GOVERNANCE`) into domain models, contracts, schemas, or new code.

---

## 1. Core Domain Entities & Principals (`KEEP` List)

| Canonical Term                         | Context   | Definition & Architectural Role                                                                                                                                                     | Banned Legacy Synonyms |
| :------------------------------------- | :-------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| **`Brand`**                            | `brand`   | Top-level merchant organization (`"Brand"` table, identified by `brandId` and unique URL `handle`).                                                                                 | `Tenant`               |
| **`BrandBranch`**                      | `brand`   | Physical storefront, home kitchen, or cloud kitchen location belonging to a `Brand` (`"BrandBranch"`, identified by `branchId`, `cityKey`, `branchKey`).                            | `Store`, `Outlet`      |
| **`BrandOwner`** (`BRAND_OWNER`)       | `iam`     | Single legal & billing principal per `Brand` holding `brand:ownership` (`BRAND_OWNER_ROLE_NAME`).                                                                                   | Standalone `OWNER`     |
| **`BrandAdmin`** (`BRAND_ADMIN`)       | `iam`     | Delegated brand executive holding all 19 assignable brand permissions; managed/suspended only by `BrandOwner` or `PlatformAdmin`.                                                   | `TenantAdmin`          |
| **`BrandStaff`**                       | `iam`     | Staff member employed by a `Brand` (`"BrandStaff"`), assigned branch roles (`StaffBranchAssignment`) and optional direct rules (`StaffDirectPermission`).                           | `Employee`, `Operator` |
| **`StaffRole`**                        | `iam`     | Predefined system role (`isSystemRole = true`) or brand-scoped custom PBAC role (`"StaffRole"`).                                                                                    | `PermissionGroup`      |
| **`StaffDirectPermission`**            | `iam`     | Per-staff, per-branch explicit `ALLOW` or `DENY` rule (`"StaffDirectPermission"`) with optional `[validFrom, expiresAt)` window (`DENY` always wins).                               | `DirectRight`          |
| **`PosTerminalDevice`**                | `iam`     | Paired or pre-provisioned POS/KDS/Kiosk terminal hardware (`"PosTerminalDevice"`) bound to a `BrandBranch` with a 4-digit `stationNumber` (`0001`–`9999`).                          | `PosMachine`           |
| **`DeviceProvisioningRequest`**        | `iam`     | Branch hardware provisioning order (`"DeviceProvisioningRequest"`) fulfilled by `PlatformAdmin` into `PRE_PROVISIONED` terminals.                                                   | `HardwareTicket`       |
| **`Customer`** (`CUSTOMER`)            | `iam`     | Storefront consumer user (`"User"` with `role = 'CUSTOMER'`) owning `CustomerAddress`, `CustomerSavedSearch`, and `CustomerFavorite`.                                               | `GuestUser`            |
| **`PlatformAdmin`** (`PLATFORM_ADMIN`) | `iam`     | Platform operator (`"User"` with `role = 'PLATFORM_ADMIN'`) requiring an approved, unexpired `SupportTicket` to mutate brand/branch data.                                           | `SuperAdmin`           |
| **`SupportTicket`**                    | `support` | Brand-authorized Just-In-Time (JIT) elevation grant (`"SupportTicket"`) scoped to a `Brand`/`BrandBranch`, `scopePermission`, and expiry window, logged in `SupportTicketAuditLog`. | `ImpersonationGrant`   |
| **`PricingPolicy`**                    | `catalog` | Brand-level or branch-level menu pricing workflow and floor discount/refund policy (`"PricingPolicy"`).                                                                             | `PricingGovernance`    |
| **`Category` & `MenuItem`**            | `catalog` | Brand-wide (`branchId = null`) or branch-local (`branchId != null`) catalog taxonomy and items (`"Category"`, `"MenuItem"`, `"ItemModifier"`).                                      | `Product`, `Dish`      |
| **`BranchMenuOverride`**               | `catalog` | Per-branch inclusion (`OPT_OUT_DEFAULT` / `OPT_IN_ONLY`), stock availability, and price override proposal (`"BranchMenuOverride"`).                                                 | `BranchItemMap`        |
| **`MenuSnapshot`**                     | `catalog` | Compiled, SHA-256 versioned storefront menu read projection per `BrandBranch` (`"MenuSnapshot"`).                                                                                   | `MenuCache`            |
| **`Order` & `OrderLineItem`**          | `orders`  | Multi-channel order (`DINE_IN`, `TAKEAWAY`, `ONLINE_DELIVERY`, `POS`) with frozen price, VAT, allergen, and modifier snapshots (`"Order"`, `"OrderLineItem"`).                      | `Basket`, `CartOrder`  |
| **`LoyaltyProgramPolicy`**             | `loyalty` | Platform-scoped or merchant-scoped loyalty maturation, expiry, and conversion rules (`"LoyaltyProgramPolicy"`).                                                                     | `LoyaltyGovernance`    |
| **`LoyaltyLedger`**                    | `loyalty` | Append-only double-state points ledger (`HELD`, `RELEASED`, `REDEEMED`, `PENDING_MATURATION`, `AVAILABLE`, `AUDIT_HOLD`, `FROZEN`, `EXPIRED`, `REVOKED`).                           | `PointsBalance`        |
| **`FinancialLedger`**                  | `billing` | Double-entry accounting journal (`SUM(debit) === SUM(credit)`) recording clearing, merchant payable, commission, VAT, and refunds (`"FinancialLedger"`).                            | `TransactionLog`       |
| **`MerchantSettlement`**               | `billing` | Periodic B2B payout statement netting `grossOnlinePayable` against `cashCommissionReceivable` and `loyaltyFeeOffset` (`"MerchantSettlement"`).                                      | `PayoutBatch`          |

---

## 2. Permission Risk Level Taxonomy (`PermissionRiskLevel`)

| Tier  | Canonical Code       | Label                      | Consent & Audit Reason Required | Scope                                                                                                                                                                                                  |
| :---- | :------------------- | :------------------------- | :------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **`STANDARD`**       | Standard Operations        | No                              | Daily counter/floor order-taking (`orders:read`, `orders:place`, `orders:settle`).                                                                                                                     |
| **2** | **`OPERATIONAL`**    | Operational Controls       | No                              | Store, menu & floor controls bounded by caps (`branch:settings:manage`, `branch:status:manage`, `branch:whitelist:manage`, `catalog:menu:manage`, `orders:discount:apply`).                            |
| **3** | **`FINANCIAL`**      | Financial & Revenue Impact | Yes                             | Pricing, comps, refunds & ledger (`catalog:price:update`, `catalog:price:approve`, `orders:comp:waive`, `orders:refund`, `ledger:read`).                                                               |
| **4** | **`ADMINISTRATIVE`** | Administrative & Security  | Yes                             | Structural, team & security administration (`brand:ownership`, `brand:branches:create`, `brand:support:authorize`, `pricing:policy:manage`, `staff:roles:manage`, `staff:manage`, `pos:devices:pair`). |

_(Banned legacy codes: `ROUTINE`, `GUARDRAILED`, `GOVERNANCE`.)_

---

## 3. Architectural Layer & Contract Terminology

| Layer / Concept             | Canonical Path / Naming Rule                                                                                                                                                                                                                                                     | Banned Legacy Terms                                                     |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------- |
| **Domain Layer**            | `apps/backend/src/<ctx>/domain/**` — imports **only** `@/core/domain/*` (including `@/core/domain/shared-types`) and sibling `domain/*` files.                                                                                                                                   | `@foodapp/db`, `node:crypto`, `process.env`, `iam-types.ts`             |
| **Outbound Contracts**      | `apps/backend/src/<ctx>/application/contracts/<capability>.ts` — plain TypeScript capability nouns (`BrandDirectory`, `IdentityDirectory`, `CredentialCrypto`, `EffectivePermissionStore`, `BrandBootstrap`, `BrandEntitlements`, `PairingOtpSender`, `TerminalSessionTracker`). | `application/ports/*`, `*Port` suffix, `I<Name>Repo`                    |
| **Handler Injected Fields** | Concise domain nouns: `boot`, `directory`, `store`, `crypto`, `entitlements`, `otpSender`, `tracker`.                                                                                                                                                                            | `onboardingAdapter`, `authRepo`, `lookup`, `permissionCache`, `otpPort` |
| **Domain Policy Functions** | `assertRoleRiskPolicy`, `assertStaffPermissionRiskPolicy`, `assertBrandOwnerRolePolicy`, `assertStaffLifecycleRankPolicy`.                                                                                                                                                       | `assertRoleRiskGovernance`, `*Governance*` in domain rules              |

---

## 4. Context Purification Status (`TODO` Tracker)

- [x] **`iam`** — Purified (`domain/` zero `@foodapp/db` & zero `node:crypto`, `application/contracts/*` suffix-free, `STRICT_ONION_CONTEXTS` + `STRICT_LANGUAGE_CONTEXTS` enforced in `architecture.context-isolation.spec.ts`).
- [ ] **`brand`** — Migrate `domain/**` to `@/core/domain/shared-types`, extract `application/contracts/*`, rename `Tenant`/`Governance` terms, and add `'brand'` to `STRICT_ONION_CONTEXTS` & `STRICT_LANGUAGE_CONTEXTS`.
- [ ] **`support`** — Migrate `domain/**` to `@/core/domain/shared-types`, extract `application/contracts/*`, and add `'support'` to `STRICT_ONION_CONTEXTS` & `STRICT_LANGUAGE_CONTEXTS`.
- [ ] **`catalog`** — Migrate `domain/**` to `@/core/domain/shared-types`, extract `application/contracts/*`, and add `'catalog'` to `STRICT_ONION_CONTEXTS` & `STRICT_LANGUAGE_CONTEXTS`.
- [ ] **`loyalty`** — Migrate `domain/**` to `@/core/domain/shared-types`, extract `application/contracts/*`, align `LoyaltyPolicy` naming, and add `'loyalty'` to `STRICT_ONION_CONTEXTS` & `STRICT_LANGUAGE_CONTEXTS`.
- [ ] **`billing`** — Migrate `domain/**` to `@/core/domain/shared-types`, extract `application/contracts/*`, and add `'billing'` to `STRICT_ONION_CONTEXTS` & `STRICT_LANGUAGE_CONTEXTS`.
- [ ] **`orders`** — Migrate `domain/**` to `@/core/domain/shared-types`, extract `application/contracts/*`, and add `'orders'` to `STRICT_ONION_CONTEXTS` & `STRICT_LANGUAGE_CONTEXTS`.

---

## 5. Additional Ubiquitous Language & Naming Conventions (ADR-026 & CQRS/ES Audit)

### A. Additional Canonical vs. Banned Terms

| Canonical Term                                                              | Context(s)                           | Naming Rule                                                                                                                                                                                 | Banned Legacy Terms                                      |
| :-------------------------------------------------------------------------- | :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------- |
| **`Catalog` / `CatalogItem` / `BranchCatalogOverride` / `CatalogSnapshot`** | `catalog`, `orders`                  | Brand-wide and branch-local catalog items, modifiers, branch overrides, and compiled SHA-256 storefront snapshots.                                                                          | `Menu`, `MenuItem`, `BranchMenuOverride`, `MenuSnapshot` |
| **`BrandType`**                                                             | `brand`, `iam`, `billing`            | Explicit 4-value archetype (`'SINGLE_BRANCH'                                                                                                                                                | 'MULTI_BRANCH'                                           | 'CLOUD_KITCHEN' | 'HOME_KITCHEN'`) driving `BRAND_TYPE_MODULES`. | `kitchenType` (on Brand), `isMultiBranchEnterprise` |
| **`Onboard` / `Create` / `Submit` / `Fulfill`**                             | `brand`, `iam`, `catalog`, `billing` | Lifecycle verbs for brand onboarding (`BrandOnboarded`), staff onboarding (`StaffMemberCreated`), and terminal hardware requests (`TerminalRequestSubmitted` / `TerminalRequestFulfilled`). | `Provision`, `Provisioning`, `BrandProvisioned`          |
| **`PosTerminal` & `TerminalRequest`**                                       | `iam`                                | Paired POS/KDS/Kiosk terminal hardware (`stationNumber` `0001`–`9999`) and branch hardware requests.                                                                                        | `PosDevice`, `DeviceProvisioningRequest`                 |
| **`PlatformStaffRole`**                                                     | `iam`                                | Internal platform staff permission bundle (`PLATFORM_SUPER_ADMIN`, `PLATFORM_FINANCE_ADMIN`, `PLATFORM_LEGAL_COMPLIANCE`, `PLATFORM_SUPPORT_OPS`, or custom).                               | `PlatformRole`                                           |

### B. 3-Segment Permission Format (`<domain>:<resource>:<action>`)

- All permission keys across `BRAND_OWNER_PERMISSIONS`, `CUSTOMER_PERMISSIONS`, and `PLATFORM_ADMIN_PERMISSIONS` must use kebab-case 3-segment `<domain>:<resource>:<action>` (e.g., `orders:order:read`, `staff:member:update`, `brand:ownership:hold`, `catalog:policy:update`, `pos:terminal:pair`, `ledger:entry:read`).
- Legacy 2-segment permission keys (`orders:read`, `staff:manage`, `brand:ownership`, `pricing:policy:manage`, `pos:devices:pair`, `ledger:read`) are banned.

### C. CQRS, Event Sourcing & Code Style Naming Conventions

- **1 Command / Query Per File:** `application/<feature>/<verb>-<noun>-command-handler.ts` (`<Verb><Noun>CommandHandler`) and `application/<feature>/<verb>-<noun>-query-handler.ts` (`<Verb><Noun>QueryHandler`).
- **Pure Event-Sourced Writes:** State-mutating `CommandHandler`s commit through `AggregateRoot` + `DomainEventCommitter` -> `DomainEventStoreTable`; zero direct `@foodapp/db` SQL writes (`sqlInsert`, `sqlUpdate`, `sqlDelete`) in `CommandHandler`s.
- **1 Idempotent Projector Per Event:** `application/events/<event-name>-event-handler.ts` claiming `consumerScopedEventId(eventId, CONSUMER_NAME)` inside `ProcessedEventTable`.
- **Read Queries:** Inject `ReadRepository` (`CORE_TOKENS.READ_REPO`) or snapshot repository; never inject `UnitOfWork` or `DomainEventCommitter` into `QueryHandler`s.
- **Singleton Controllers & Buses:** Register HTTP controllers and `CommandBus` / `QueryBus` as `'singleton'`; resolve per-request context via `AsyncLocalStorage` (`getAmbientRequest()` / `getAmbientScope()`).
- **Zero Spread Operators:** Use explicit property assignment, `Array.from(...)`, or `Object.assign(...)` instead of `{ ...obj }` or `[...arr]`.
