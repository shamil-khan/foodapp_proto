# Brand Registration, Provisioning & Onboarding Flow

This document explains the end-to-end event-driven onboarding lifecycle across **`Brand`**, **`IAM`**, and **`Catalog`**, why each event/handler name exists, and how failures are rolled back via saga compensation.

---

## 1. Terminology & Stage Distinction

| Term / Stage                                 | Owner Context                        | Meaning & Responsibility                                                                                                                                                                                                      |
| :------------------------------------------- | :----------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`RegisterBrand`** _(Command)_              | `Brand`                              | Inbound HTTP/command request (`POST /api/brands/register` or `POST /api/admin/brands`) validating uniqueness (`handle`) and creating `BrandAggregate`.                                                                        |
| **`BrandRegistered`** _(Domain Event)_       | `Brand`                              | Raised by `BrandAggregate.register(...)` and persisted to `PgEventStore`. Signals that a new brand tenant has been accepted at the domain level.                                                                              |
| **`BrandProvisioned`** _(Integration Event)_ | `Brand` -> `IAM`, `Catalog`          | Published **strictly post-commit** by `Brand` (`BrandRegisteredEventHandler`) _after_ `Brand`, initial `BrandBranch`, `BrandLayout`, and `PaymentConfig` rows are committed in PostgreSQL so downstream foreign keys succeed. |
| **`Onboarding`** _(Multi-Context Workflow)_  | `Brand` (`Saga`), `IAM`, `Catalog`   | Coordinated setup across all 3 contexts (`BrandOnboardingSaga`) that provisions RBAC roles, owner staff credentials, default pricing policy, starter menu category/item, and branch menu snapshot.                            |
| **`Compensation`** _(Rollback Workflow)_     | `Brand` (`Saga`) -> `IAM`, `Catalog` | Triggered if either `IAM` or `Catalog` fails during onboarding (`BrandOnboardingStepFailed`), emitting `BrandOnboardingCompensationRequested` so `BrandCompensationEventHandler` purges partial rows cleanly.                 |

---

## 2. End-to-End Sequence Diagram (Mermaid)

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'fontFamily': 'Inter, Segoe UI, sans-serif', 'fontSize': '13px', 'actorBkg': '#1e293b', 'actorTextColor': '#f8fafc', 'actorBorder': '#475569', 'signalColor': '#64748b', 'signalTextColor': '#0f172a', 'labelBoxBkgColor': '#f1f5f9', 'labelBoxBorderColor': '#94a3b8', 'labelTextColor': '#0f172a', 'loopTextColor': '#334155', 'noteBkgColor': '#fef9c3', 'noteTextColor': '#1e293b' }}}%%
sequenceDiagram
    autonumber
    actor Client as Seller / Admin

    box rgba(59, 130, 246, 0.12) Brand Context
        participant BrandCmd as RegisterBrandCommandHandler
        participant BrandAgg as BrandAggregate & PgEventStore
        participant BrandProj as BrandRegisteredEventHandler
        participant Saga as BrandOnboardingSaga
    end

    box rgba(16, 185, 129, 0.12) IAM Context
        participant IAM as BrandOnboardingEventHandler
    end

    box rgba(245, 158, 11, 0.12) Catalog Context
        participant Catalog as BrandOnboardingEventHandler
    end

    Client->>BrandCmd: POST /api/brands/register
    BrandCmd->>BrandAgg: register() raises BrandRegistered
    BrandAgg-->>Saga: BrandRegistered (post-commit)
    Saga->>Saga: Create Saga (AWAITING_IAM_AND_CATALOG_BOOTSTRAP)

    BrandAgg-->>BrandProj: BrandRegistered (post-commit)
    BrandProj->>BrandProj: Tx: Insert Brand, BrandBranch, BrandLayout, PaymentConfig
    BrandProj-->>IAM: BrandProvisioned (post-commit)
    BrandProj-->>Catalog: BrandProvisioned (post-commit)

    par Parallel Bounded-Context Bootstrap
        IAM->>IAM: Seed RBAC roles & owner BrandStaff
        alt IAM Succeeds
            IAM-->>Saga: BrandOwnerBootstrapped
        else IAM Fails
            IAM-->>Saga: BrandOnboardingStepFailed
        end
    and
        Catalog->>Catalog: Seed PricingPolicy, Category, MenuItem & MenuSnapshot
        alt Catalog Succeeds
            Catalog-->>Saga: BrandCatalogInitialized
        else Catalog Fails
            Catalog-->>Saga: BrandOnboardingStepFailed
        end
    end

    alt Both IAM & Catalog Succeeded
        rect rgba(16, 185, 129, 0.15)
            Saga->>Saga: Mark Saga COMPLETED
        end
    else Either Step Failed
        rect rgba(239, 68, 68, 0.15)
            Saga-->>IAM: BrandOnboardingCompensationRequested
            Saga-->>Catalog: BrandOnboardingCompensationRequested
            IAM->>IAM: BrandCompensationEventHandler purges staff & roles
            Catalog->>Catalog: BrandCompensationEventHandler purges menu & policy
            Saga->>Saga: Purge Brand, Branch, Layout, PaymentConfig (FAILED)
        end
    end
```

---

## 3. Handler & DI Token Naming Convention Across Contexts

Inside each bounded context, class and file names stay concise without redundant context prefixes, while DI token values and `Provides` keys place the **context prefix at the beginning** (`<ctx><Name>`) to prevent collisions in the root Inferdi container:

| Bounded Context | File Path                                                        | Exported Class                  | DI Token Value & `Provides` Key          |
| :-------------- | :--------------------------------------------------------------- | :------------------------------ | :--------------------------------------- |
| **`brand`**     | `brand/application/events/brand-registered-event-handler.ts`     | `BrandRegisteredEventHandler`   | `'brandRegisteredEventHandler'`          |
| **`brand`**     | `brand/application/events/brand-onboarding-saga.ts`              | `BrandOnboardingSaga`           | `'brandOnboardingSaga'`                  |
| **`iam`**       | `iam/application/events/brand-onboarding-event-handler.ts`       | `BrandOnboardingEventHandler`   | `'iamBrandOnboardingEventHandler'`       |
| **`iam`**       | `iam/application/events/brand-compensation-event-handler.ts`     | `BrandCompensationEventHandler` | `'iamBrandCompensationEventHandler'`     |
| **`iam`**       | `iam/infrastructure/brand-onboarding-adapter.ts`                 | `BrandOnboardingAdapter`        | `'iamBrandOnboardingAdapter'`            |
| **`catalog`**   | `catalog/application/events/brand-onboarding-event-handler.ts`   | `BrandOnboardingEventHandler`   | `'catalogBrandOnboardingEventHandler'`   |
| **`catalog`**   | `catalog/application/events/brand-compensation-event-handler.ts` | `BrandCompensationEventHandler` | `'catalogBrandCompensationEventHandler'` |

---

## 4. Key Architectural Invariants

1. **Parent-First Persistence (`BrandRegistered` -> `BrandProvisioned`):** `IAM` and `Catalog` never subscribe directly to `BrandRegistered` because `Brand` and `BrandBranch` SQL rows might not exist yet. `BrandRegisteredEventHandler` commits those parent rows first and only then emits `BrandProvisioned`.
2. **Idempotent Event Consumption (`consumerScopedEventId`):** Every event handler and saga step claims `consumerScopedEventId(event.eventId, CONSUMER_NAME)` inside `ProcessedEventTable` within the same database transaction as its writes, ensuring duplicate deliveries are safely ignored.
3. **Type-Safe Rollback (`sqlDelete`):** Compensation handlers purge partially seeded records in reverse foreign-key dependency order using `@foodapp/db` `sqlDelete(...)` builders rather than raw SQL strings.
