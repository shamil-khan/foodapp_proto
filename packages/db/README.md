# `@foodapp/db` — Database Schema, Migrations & Seeds

PostgreSQL schema, sequential SQL migrations, deterministic development/test seeds, typed SQL query builders (`sqlSelect`, `sqlInsert`, `sqlUpdate`, `sqlSoftDelete`), and generated TypeScript table metadata (`pg`).

## Common Commands

| Command           | Description                                                           |
| :---------------- | :-------------------------------------------------------------------- |
| `pnpm db:migrate` | Create DB if missing, apply pending migrations, and run `db:codegen`  |
| `pnpm db:seed`    | Run ordered seed files from `seeds/` inside a single transaction      |
| `pnpm db:codegen` | Regenerate `generated/schema.generated.ts` from live DB               |
| `pnpm db:bundle`  | Build `generated/bundles/migrations.bundle.sql` and `seed.bundle.sql` |
| `pnpm format:sql` | Format all `migrations/*.sql` and `seeds/*.sql` via `sql-formatter`   |

---

## Migrations (`packages/db/migrations/`)

| File                                                       | Description                                                                                                                            |
| :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `001_foundational_auth.sql`                                | Core `User`, `Session`, `Account`, `Verification` tables and `PlatformRole` enum                                                       |
| `002_geo_and_drivers.sql`                                  | `UserAddress` and `DriverProfile` with active postcode sector routing                                                                  |
| `003_tenants_and_pos_tables.sql`                           | Initial `Brand`, `BrandLayout`, `PaymentConfig`, `BrandStaff`, `DiningTable`, and `PaymentPolicy` enum                                 |
| `004_menus_allergens_snapshots.sql`                        | `Category`, `MenuItem` (VAT, allergens, KDS routing), `ItemModifier`, `MenuSnapshot`                                                   |
| `005_pos_orders_promos_ledgers.sql`                        | `Order`, `OrderLineItem`, `OrderLineModifier`, `OrderMilestoneLog`, `OrderOffer`, `Promotion`, `LoyaltyLedger`, `FinancialLedger`      |
| `006_audit_and_versioning.sql`                             | Adds `rowVersion`, `createdBy`, `updatedBy`, `deletedAt`, `deletedBy`, and active partial indexes across core tables                   |
| `007_phone_and_admin_auth.sql`                             | Adds phone verification (`phoneNumber`, `phoneNumberVerified`), ban controls, and session impersonation                                |
| `008_event_sourcing_and_sagas.sql`                         | Append-only `DomainEventStore`, `AggregateMemento` snapshots, and `_Saga_State` orchestration                                          |
| `009_tenant_subdomain_roles_and_rights.sql`                | Normalized PBAC tables (`StaffRole`, `StaffRolePermission`) and `BrandStaff.roleId`                                                    |
| `010_multi_branch_restaurants.sql`                         | Multi-branch `BrandBranch`, `PricingPolicy`, `BranchMenuOverride`, `StaffBranchAssignment`, ingredient tags, and `Brand.handle`        |
| `011_orders_billing_loyalty.sql`                           | Order state machines, POS offline sync, `MerchantSettlement`, `ProcessedEvent`, `LoyaltyProgramPolicy`, and `LoyaltyLedger` extensions |
| `012_iam_direct_permissions_and_support_tickets.sql`       | Policy-based `StaffDirectPermission` (`ALLOW`/`DENY`) and brand-authorized JIT `SupportTicket` + `SupportTicketAuditLog`               |
| `013_catalog_branch_projection.sql`                        | Local `CatalogBranchProjection` read-model table and backfill for zero-cross-context snapshot compilation                              |
| `014_staff_username_and_owner_phone.sql`                   | Makes `BrandStaff.email` optional and adds per-brand `username` and `phoneNumber` / `phoneVerified`                                    |
| `015_branch_online_discovery_and_customer_preferences.sql` | Adds `BrandBranch.county` & `servesOnline`, plus `CustomerAddress`, `CustomerSavedSearch`, and `CustomerFavorite`                      |

| `016_brand_and_order_currency.sql` | Adds `countryCode` and `currencyCode` to `Brand`, `Order`, and `CatalogBranchProjection` |
| `017_pos_devices_and_staff_pin.sql` | Adds `PosTerminalDevice`, `DeviceProvisioningRequest`, `BrandBranch.allowedCidrs`, and `BrandStaff.staffCode` / `pinHash` |
| `018_foreign_keys_and_integrity_constraints.sql` | Adds missing FK constraints and standardizes `OPT_OUT_DEFAULT` / `OPT_IN_ONLY` selection modes |
| `019_terminal_telemetry_station_number_and_soft_delete.sql` | Adds terminal `stationNumber`, `hardwareId`, `PermissionRiskLevel`, staff suspension, and up to 5 regional ID proofs |
| `020_regional_billing_legal_platform_rbac.sql` | Adds `BrandType`, regional billing plans/discounts/gateways, locked subscriptions, legal agreements, risk holds, and platform PBAC |
| `021_rename_menu_to_catalog.sql` | Renames `MenuItem` -> `CatalogItem`, `BranchMenuOverride` -> `BranchCatalogOverride`, `MenuSnapshot` -> `CatalogSnapshot`, and `CatalogSelectionMode` |

---

## Seeds (`packages/db/seeds/`)

| File                      | Description                                                                                                |
| :------------------------ | :--------------------------------------------------------------------------------------------------------- |
| `00_functions.sql`        | Helper `pg_temp.seed_actor()` UUID function for audit columns                                              |
| `01_identity.sql`         | 10 global platform `User` accounts (`PLATFORM_ADMIN`, `CUSTOMER`, `DRIVER`) + 3 `DriverProfile` rows       |
| `02_catalog_brands.sql`   | 5 archetype `Brand` records, `BrandLayout`, `PaymentConfig`, and brand `PricingPolicy` rows                |
| `03_catalog_branches.sql` | 8 physical `BrandBranch` locations (`HOME_KITCHEN`, `BRAND_BRANCH`, `CLOUD_KITCHEN`) + catalog projections |
| `04_pbac_roles_staff.sql` | 4 system `StaffRole` presets (18 PBAC rights), 10 `BrandStaff` users, and `StaffBranchAssignment` rows     |
| `05_catalog_menus.sql`    | 5 `Category` rows, 6 `MenuItem` entries with `#ingredient` hashtags, and 2 `BranchMenuOverride` rules      |
| `06_loyalty_promos.sql`   | Platform + merchant `LoyaltyProgramPolicy` configs and `UKLAUNCH20` promotion                              |
| `07_support_tickets.sql`  | 2 brand-authorized JIT `SupportTicket` fixtures (1 active catalog add-on ticket, 1 expired rescue ticket)  |

| `08_pos_devices_and_staff_pin.sql` | Seeds `PermissionRiskLevel` tiers, staff codes, PIN hashes (KFC `123123`), and default `PosTerminalDevice` rows |
| `09_regional_billing_legal_platform_rbac.sql` | Seeds 4 `PlatformStaffRole` presets, 13 regional billing plans, discount policies, payment gateways, legal agreements, and `BrandSubscription` rows |

---

## Quick Test Fixture Reference

### Global Platform Users (`01_identity.sql`)

| Name     | Email              | Role             | UUID                                   |
| :------- | :----------------- | :--------------- | :------------------------------------- |
| **John** | `john@example.com` | `PLATFORM_ADMIN` | `00000000-0000-4000-8000-000000000001` |
| **Tom**  | `tom@example.com`  | `PLATFORM_ADMIN` | `00000000-0000-4000-8000-000000000002` |
| **Zara** | `zara@example.com` | `CUSTOMER`       | `11111111-1111-4111-8111-111111111111` |
| **Amy**  | `amy@example.com`  | `CUSTOMER`       | `11111111-1111-4111-8111-111111111112` |
| **Mia**  | `mia@example.com`  | `CUSTOMER`       | `11111111-1111-4111-8111-111111111113` |
| **Ben**  | `ben@example.com`  | `CUSTOMER`       | `11111111-1111-4111-8111-111111111114` |
| **Ella** | `ella@example.com` | `CUSTOMER`       | `11111111-1111-4111-8111-111111111115` |
| **Sam**  | `sam@example.com`  | `DRIVER`         | `22222222-2222-4222-8222-222222222221` |
| **Leo**  | `leo@example.com`  | `DRIVER`         | `22222222-2222-4222-8222-222222222222` |
| **Max**  | `max@example.com`  | `DRIVER`         | `22222222-2222-4222-8222-222222222223` |

### Brands & Branches (`02_catalog_brands.sql` & `03_catalog_branches.sql`)

| Brand (`handle`)                        | Branch (`cityKey` / `branchKey`)   | Kitchen Type                   | Branch UUID                            |
| :-------------------------------------- | :--------------------------------- | :----------------------------- | :------------------------------------- |
| **Zara's Kitchen** (`zaras-kitchen`)    | Whitechapel (`london/whitechapel`) | `HOME_KITCHEN`                 | `b0000000-0000-4000-8000-000000000001` |
| **BiteIn** (`bitein`)                   | Westminster (`london/westminster`) | `BRAND_BRANCH`                 | `b0000000-0000-4000-8000-000000000002` |
| **BurgerLab Cloud** (`burgerlab-cloud`) | Shoreditch (`london/shoreditch`)   | `CLOUD_KITCHEN`                | `b0000000-0000-4000-8000-000000000003` |
| **PizzaIn** (`pizzain`)                 | Deansgate (`manchester/deansgate`) | `BRAND_BRANCH`                 | `b0000000-0000-4000-8000-000000000004` |
| **PizzaIn** (`pizzain`)                 | Didsbury (`manchester/didsbury`)   | `BRAND_BRANCH` (`OPT_IN_ONLY`) | `b0000000-0000-4000-8000-000000000005` |
| **Pizza Hut** (`pizza-hut`)             | Clifton (`bristol/clifton`)        | `BRAND_BRANCH`                 | `b0000000-0000-4000-8000-000000000006` |
| **Pizza Hut** (`pizza-hut`)             | Edgbaston (`birmingham/edgbaston`) | `BRAND_BRANCH`                 | `b0000000-0000-4000-8000-000000000007` |
| **Pizza Hut** (`pizza-hut`)             | Solihull (`birmingham/solihull`)   | `MULTI_BRANCH` (`OPT_IN_ONLY`) | `b0000000-0000-4000-8000-000000000008` |

| **KFC** (`kfc`) | Covent Garden (`london/covent-garden`) | `SINGLE_BRANCH` | `b0000000-0000-4000-8000-000000000009` |

### POS Staff Logins (`04_pbac_roles_staff.sql`)

_(Dev password check accepts any non-empty password string such as `Password123!`.)_

| Name     | Email                     | Username | `brandHandle`     | PBAC Role             | Assigned Branches            |
| :------- | :------------------------ | :------- | :---------------- | :-------------------- | :--------------------------- |
| **Zara** | `zara@zaras-kitchen.com`  | `zara`   | `zaras-kitchen`   | `BRAND_OWNER`         | Whitechapel                  |
| **John** | `john@bitein.com`         | `john`   | `bitein`          | `BRAND_OWNER`         | Westminster                  |
| **Leo**  | `leo@burgerlab-cloud.com` | `leo`    | `burgerlab-cloud` | `BRAND_OWNER`         | Shoreditch                   |
| **Sam**  | `sam@pizzain.com`         | `sam`    | `pizzain`         | `BRAND_OWNER`         | Deansgate, Didsbury          |
| **Mia**  | `mia@pizzain.com`         | `mia`    | `pizzain`         | `BRANCH_MANAGER`      | Deansgate                    |
| **Ella** | `ella@pizzain.com`        | `ella`   | `pizzain`         | `CASHIER`             | Didsbury                     |
| **Tom**  | `tom@pizza-hut.com`       | `tom`    | `pizza-hut`       | `BRAND_OWNER`         | Clifton, Edgbaston, Solihull |
| **Max**  | `max@pizza-hut.com`       | `max`    | `pizza-hut`       | `OPERATIONAL_MANAGER` | Clifton, Edgbaston           |
| **Ben**  | `ben@pizza-hut.com`       | `ben`    | `pizza-hut`       | `BRANCH_MANAGER`      | Edgbaston                    |
| **Amy**  | `amy@pizza-hut.com`       | `amy`    | `pizza-hut`       | `CASHIER`             | Clifton                      |

| **Rex** | `rex@kfc.com` | `rex` | `kfc` | `BRAND_OWNER` | Covent Garden (PIN `123123`) |
| **Jay** | `jay@kfc.com` | `jay` | `kfc` | `BRANCH_MANAGER` | Covent Garden (PIN `123123`) |
| **Taz** | `taz@kfc.com` | `taz` | `kfc` | `CASHIER` | Covent Garden (PIN `123123`) |

### Sample Menu Items, Promo & Support Tickets (`05_catalog_menus.sql`, `06_loyalty_promos.sql`, `07_support_tickets.sql`)

- **Chicken Tikka Feast Pizza (Large):** `e0000000-0000-4000-8000-000000000004` (`pizzain`, £14.99 base / £15.99 Didsbury override)
- **Super Supreme Stuffed Crust:** `e0000000-0000-4000-8000-000000000006` (`pizza-hut`, £17.49 base, category `d0000000-0000-4000-8000-000000000005`)
- **Platform Promo Code:** `UKLAUNCH20` (20% off, min subtotal £15.00, max discount £10.00)
- **Active JIT Support Ticket:** `70000000-0000-4000-8000-000000000001` (`zaras-kitchen` / Whitechapel, scope `platform:support:catalog-override`)
- **Expired JIT Support Ticket:** `70000000-0000-4000-8000-000000000002` (`pizza-hut` / Clifton, scope `platform:support:branch-override`)
