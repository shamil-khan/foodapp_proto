# ADR-025: POS Team, Role & Terminal Management, High-Risk Permission Consent & Centralized Access Registries

- **Status:** Implemented & Verified
- **Packages:** `@foodapp/db`, `@foodapp/backend`, `@foodapp/frontend`

## 1. Problem Statement & Architectural Goal

- **Monolithic Team UI & Developer-Harness Ergonomics:** Currently, `apps/frontend/src/routes/pos/_authenticated/team.tsx` acts as a single "God UI" combining inline staff creation (with a hardcoded dummy default password), staff listing, PIN management, permission overrides, inline role creation (hardcoding `['orders:read', 'orders:place']`), and terminal hardware provisioning. Furthermore, `StaffAccessDialog` renders raw colon-delimited permission codes (e.g., `orders:comp:waive`) instead of plain-English descriptions, silently toggles financial/security permissions in a narrow side drawer with zero manager consent or audit logging, and gates the permission catalog query solely behind `staff:roles:manage` (blocking managers who only hold `staff:manage`).
- **Scattered Route Paths, API Keys & Permission Literals:** Across `@foodapp/frontend`, raw route paths (`'/pos/team'`), raw API URLs (`'/api/pos/staff'`, `'/api/pos/roles'`, `'/api/pos/devices'`), and raw permission strings (`'staff:roles:manage'`, `'pos:devices:pair'`, `'orders:refund'`) are duplicated across route guards, nav menus, and components—creating fragile spaghetti coupling.
- **Terminal Hardware Identity, 4-Digit Station Numbering & Unpair Loopholes:**
  - `"PosTerminalDevice"` lacks a 4-digit branch station number (`0001`–`9999`) for receipts/KDS displays and lacks typed relational columns (`hardwareId`, `hardwarePlatform`, `deviceModel`, `pairedIpAddress`, `assetTag`) to identify physical tablets across re-pairings without `JSONB`.
  - `POST /api/pos/device/unpair` currently clears only the browser's `pos_device_token` cookie without revoking or soft-deleting the server-side `"PosTerminalDevice"` record or verifying `pos:devices:pair`, leaving orphaned `ACTIVE` rows and locked station labels/numbers.
- **Architectural Goal:** Decompose team governance into clean, zero-modal sub-routes (`/pos/team`, `/pos/team/roles`, `/pos/team/terminals`) backed by centralized Route/Endpoint Registries, GoF **Specification**, **Facade**, **Strategy**, **Command**, and **Adapter** patterns, strongly typed OpenAPI permission catalog descriptions with an inline High-Risk Consent Bar, library-backed telemetry (`@capacitor/device`, `ua-parser-js`) and OTP inputs (`input-otp`), live 4-digit station number availability checks, and soft-delete terminal unpairing.

## 2. Architectural Decisions (Q&A)

### Q1. Team & Role Governance Navigation, Centralized Architecture & High-Risk Consent UX

- **Considered Options:**
  - _Option A (Selected):_ **Dedicated Sub-Routes (`/pos/team`, `/pos/team/roles`, `/pos/team/terminals`) + Left Settings Rail (Desktop) & Breadcrumb Drill-Downs + Inline Sticky High-Risk Consent Bar + Centralized Registries** — Split the monolithic `team.tsx` into real TanStack Router sub-routes with a sleek borderless Left Settings Rail on desktop and breadcrumb drill-down pages on tablet/mobile (**zero modals, zero nested pill tabs**). Centralize all route paths (`app-routes.ts`), API endpoints/query keys (`api-routes.ts`), and permission rules (`permissions.ts` via GoF **Specification** & **Strategy**). Render permissions grouped by domain using the backend's typed `catalog` `label`, `description`, and `riskLevel`, and show an **inline sticky warning & consent banner** at the bottom of the editor whenever unsaved changes grant any `HIGH_RISK` right—requiring an acknowledgment checkbox (`<Checkbox>`) and optional audit reason logged on the backend. — **Pros:** Eliminates God UI and modal fatigue; deep-linkable URLs; eliminates scattered path/permission strings; works cleanly across desktop, tablet, and mobile; enforces explicit manager consent and audit trail on privilege escalation. | **Cons:** Adds dedicated sub-route files and centralized registry modules.
  - _Option B:_ **Hub Overview Cards (`/pos/team`) + Full-Width Drill-Down Pages + Inline Sticky Consent Bar** — Render summary cards on `/pos/team` linking to full-width drill-down views with `← Team` breadcrumbs. — **Pros:** Minimal navigation chrome on small tablets. | **Cons:** Requires an extra navigation step from `/pos/team` to switch between Roles and Terminals on desktop.
  - _Option C:_ **Top Header Underline Links + Drill-Down Pages + Inline Sticky Consent Bar** — Use horizontal underline links above the page header instead of a left settings rail. — **Pros:** Full width on desktop. | **Cons:** Crowds the existing POS top header bar on medium viewports.

- **User Commentary & Trade-Off Evaluation:**
  - _User Verbatim:_ `"team ui is highly dumb, -> looks dev is making for testing data, not a proper UI, permissions are code , end -> user do not know what each permission do, backend should give proper text or UI add its details(suggest) -> why assigning permissions in right bar, its critical business operation must warn brand owner or manager, get his consent -> creating staff/role should be splitted, means team.tsx is a god UI which doing all stuff"`
  - _User Verbatim:_ `"do not like modal dialoges (until necesarry) revise option suggest as per industru standard"`
  - _User Verbatim:_ `"while tabs also looks obselete (guide me)"`
  - _User Verbatim:_ `"i noticed api/paths, permissions are scattered accross the app, need centralize location, avoid sphagetti code, use well known patterns (GOF) and what other well known patterns (i think MVC, MVVM, MVP are obselete now in favor or composition) guid me on that first,"`
  - _User Verbatim:_ `"A validation must be needed and"`
  - _Evaluation:_ Selected **Option A** with shared `zod` schema validation and GoF patterns (**Facade** for domain API/mutations, **Specification** for `AccessSpec` permission checks, **Strategy** for effective rule & high-risk consent evaluation, **Command** for audited access updates, and **Adapter** for platform device telemetry). Replacing nested tabs and popups with real sub-routes and an inline sticky consent bar aligns with modern SaaS standards (Linear, Stripe, Shopify).
- **Selected Implementation:** Strongly type `GET /api/pos/roles/rights` (`catalog` with `key`, `group`, `label`, `description`, `riskLevel`) in `iam-staff-role-schemas.ts`; accept optional `consentAcknowledged` and `auditReason` on `PATCH /api/pos/staff/{staffId}/branch-access` and `POST/PATCH /api/pos/roles` (enforcing `consentAcknowledged: true` whenever high-risk rights are granted); build `src/lib/app-routes.ts`, `src/lib/api-routes.ts`, `src/lib/permissions.ts`, and `src/features/pos-team/` with sub-routes `/pos/team`, `/pos/team/new`, `/pos/team/$staffId`, `/pos/team/roles`, `/pos/team/roles/new`, `/pos/team/roles/$roleId`, and `/pos/team/terminals`.
### Q2. 4-Digit Branch Station Numbering (`0001`–`9999`) with Live Availability Service Check

- **Considered Options:**
  - _Option A (Selected):_ **Full-Width Station Name + Auto-Suggested Next Available 4-Digit Number + Debounced Live Availability Check (`GET /api/pos/device/station-availability`) + Pre-Filled Dev OTP** — Place **Station Name** on its own full-width row on Step 1 of `TerminalActivationGate`, followed by a 4-digit **Station Number** field (`0001`–`9999`, validated deterministically via character-code/integer checks—**zero regex**). Auto-suggest the branch's lowest unused 4-digit number once `brandHandle` and `staffIdentifier` are known, and run a debounced (`300ms`) live availability check via `GET /api/pos/device/station-availability` whenever the user types 4 digits (displaying inline available/taken feedback and the next free suggestion). Enforce strict uniqueness per active branch via a PostgreSQL partial unique index (`UNIQUE (branch_id, station_number) WHERE deleted_at IS NULL AND status = 'ACTIVE'`). In `NODE_ENV !== 'production'`, auto-fill the 6-slot `input-otp` field on Step 2 with `devOtpPreview` (`123456`). — **Pros:** Combines auto-suggestion and manual zone numbering (`0101`, `0201`); instant live feedback while typing; zero regex; race-safe DB uniqueness; 1-click dev OTP verification. | **Cons:** Adds a lightweight rate-limited availability query endpoint.
  - _Option B:_ **Leave-Blank-for-Auto + Live Check Only When Typing 4 Digits** — Keep the input blank by default and only query availability when 4 digits are typed. — **Pros:** Skips initial suggestion fetch. | **Cons:** User does not see the auto-assigned number until Step 2.
  - _Option C:_ **Mode Toggle (`Auto-Assign` vs. `Manual 4-Digit`) + Live Check** — Hide the 4-digit input behind an `Auto-Assign` / `Manual` toggle. — **Pros:** Fewer visible inputs by default. | **Cons:** Requires an extra toggle tap to enter a custom station number.

- **User Commentary & Trade-Off Evaluation:**
  - _User Verbatim:_ `"station input still not capture full line"`
  - _User Verbatim:_ `"avoid using regex, needed both manual and auto 9 is suggestion, unique always, revise options do not lock"`
  - _User Verbatim:_ `"on typing number, auto check its available via service call(its pos so not much request in prod), revise options"` -> `"A"`
  - _Evaluation:_ Selected **Option A**. Using deterministic char-code/integer helpers (`isValidFourDigitStationNumber`, `formatStationNumber`) avoids regex completely, while rate-limiting `GET /api/pos/device/station-availability` in Redis (and validating `brandHandle` + `staffIdentifier` with `pos:devices:pair`) prevents unauthenticated branch enumeration while giving instant live feedback during low-volume POS terminal setup.
- **Selected Implementation:** Add `GET /api/pos/device/station-availability` in `iam-routes.ts` / `device-commands.ts`, add `stationNumber` (`VARCHAR(4) NOT NULL`) with a partial unique index to `"PosTerminalDevice"` in migration `007`, and build `StationNumberField` + `input-otp` Step 2 auto-fill in `TerminalActivationGate`.

### Q3. Hardware Identification & Library-Driven Telemetry Columns (`"PosTerminalDevice"`)

- **Considered Options:**
  - _Option A (Selected):_ **Library-Driven Auto-Capture (`@capacitor/device` + `ua-parser-js`) into Typed Relational Columns + Optional `assetTag`** — Implement a `DeviceTelemetryAdapter` backed by `@capacitor/device@^9.0.2` (`Device.getId()` + `Device.getInfo()`) and `ua-parser-js@^2.0.11` (for Web/PWA browser/OS/tablet model extraction—zero custom UA regexes) to populate explicit, strongly typed columns on `"PosTerminalDevice"` (zero `JSONB`): `stationNumber` (`VARCHAR(4) NOT NULL`), `hardwareId` (`VARCHAR(128) NOT NULL`), `hardwarePlatform` (`VARCHAR(32) NOT NULL`), `deviceModel` (`VARCHAR(120) NULL`), server-captured `pairedIpAddress` (`VARCHAR(45) NULL`), and an optional manager-entered `assetTag` (`VARCHAR(64) NULL`) for physical serial numbers or printed Wi-Fi MAC stickers. — **Pros:** Battle-tested cross-platform device/browser detection; zero custom UA regexes; zero `JSONB`; respects OS/browser MAC sandbox rules while supporting physical serial/MAC asset tags; links re-paired hardware history via `(brandId, hardwareId)`. | **Cons:** Adds `@capacitor/device` and `ua-parser-js` to `@foodapp/frontend`.
  - _Option B:_ **Auto-Capture via `@capacitor/device` + `ua-parser-js` Only (No `assetTag` Input)** — Omit the optional `assetTag` field on Step 1. — **Pros:** One fewer optional field during pairing. | **Cons:** IT/ops staff cannot record printed serial numbers or MAC stickers from the tablet box.
  - _Option C:_ **Minimal Identity (`stationNumber` + `hardwareId` + `pairedIpAddress` Only)** — Omit `hardwarePlatform`, `deviceModel`, and `assetTag`. — **Pros:** Smaller table schema. | **Cons:** Terminal management UI cannot show device OS or hardware model.

- **User Commentary & Trade-Off Evaluation:**
  - _User Verbatim:_ `"hold the question and advice any lib that does this telemetry info auto, because its capture edge cases, same to the pin/otp etc, need to revise all of them in this adr, do not like micro adr"` -> `"A"`
  - _Evaluation:_ Selected **Option A**. Delegating device ID and User-Agent parsing to `@capacitor/device` and `ua-parser-js` eliminates fragile custom UA parsing and handles Android, iOS, and desktop/tablet browsers uniformly while keeping every database attribute in explicit relational columns.
- **Selected Implementation:** Add `stationNumber`, `hardwareId`, `hardwarePlatform`, `deviceModel`, `pairedIpAddress`, and `assetTag` to `"PosTerminalDevice"` in migration `007`, accept these typed fields in `RequestDevicePairingBody` / `DevPairDeviceBody`, and implement `DeviceTelemetryAdapter` in `@foodapp/frontend`.

### Q4. Terminal Exit / Unpair Lifecycle & Inline Confirmation (`POST /api/pos/device/unpair`)

- **Considered Options:**
  - _Option A (Selected):_ **Soft-Delete Active Terminal Row (`deletedAt = now()`, `status = 'REVOKED'`) + Inline Two-Step Confirmation Bar (Zero Modal)** — Require both a valid `pos_device_token` cookie and an authenticated staff session with `pos:devices:pair` on `POST /api/pos/device/unpair`. Soft-delete the `"PosTerminalDevice"` row (`deletedAt = now()`, `status = 'REVOKED'`) and clear the `pos_device_token` cookie. Because partial unique indexes on `(branchId, stationNumber)` and `(branchId, lower(terminalLabel))` filter `WHERE deletedAt IS NULL AND status = 'ACTIVE'`, unpairing immediately releases the `#0001` station number and station name for reuse while preserving the historical audit trail of that `hardwareId`. On the frontend, replace `window.confirm()` with a clean inline two-step confirmation bar (`"Unpair this terminal? [Confirm Unpair] [Cancel]"`). — **Pros:** Closes the server-side cookie replay loophole; immediately frees `#0001` station numbers and labels; preserves hardware audit history; zero `window.confirm()` or modals. | **Cons:** Requires an active staff shift with `pos:devices:pair` to unpair.
  - _Option B:_ **Revoke Without Soft-Delete (`status = 'REVOKED'`, `deletedAt` Left `NULL`)** — Keep revoked rows visible in the primary active list. — **Pros:** Revoked devices stay visible in the primary list without a "Show History" toggle. | **Cons:** Clutters active branch terminal lists with decommissioned devices.
  - _Option C:_ **Hard-Delete `"PosTerminalDevice"` Row on Unpair** — Permanently `DELETE` the row from PostgreSQL. — **Pros:** Zero historical rows in the table. | **Cons:** Destroys audit history of previously paired hardware and IPs.

- **User Commentary & Trade-Off Evaluation:**
  - _User Verbatim:_ `"A"`
  - _Evaluation:_ Selected **Option A**. Soft-deleting `"PosTerminalDevice"` on unpair ensures immediate server-side token invalidation, frees unique station numbers/labels cleanly via partial unique indexes, and retains full device audit history without `window.confirm()`.
- **Selected Implementation:** Add `deletedAt` (`TIMESTAMPTZ NULL`) and partial unique indexes to `"PosTerminalDevice"` in migration `007`, update `UnpairPosDeviceHandler` to require `pos:devices:pair` and soft-delete the active terminal record, and replace `window.confirm()` in `_authenticated.tsx` with an inline confirmation bar.

### D1. 4-Tier Permission Risk Level Table & Dynamic Risk Metadata

- **Trigger & User Approval:** Codebase inspection during `@foodapp/db` and `@foodapp/backend` implementation (`[D1]`) established an extensible `"PermissionRiskLevel"` lookup table (`ROUTINE`, `GUARDRAILED`, `FINANCIAL`, `GOVERNANCE`) instead of binary `STANDARD`/`HIGH_RISK` flags so consent and audit-reason obligations are data-driven.
- **Approved Design:** Seed `"PermissionRiskLevel"` in `08_pos_devices_and_staff_pin.sql`, expose `riskPolicies` and enriched `catalog` entries (`riskLevel`, `riskLabel`, `requiresConsent`, `requiresAuditReason`) in `GET /api/pos/roles/rights`, and enforce `RISK_CONSENT_REQUIRED` / `AUDIT_REASON_REQUIRED` in `StaffRoleAggregate` and `StaffMemberAggregate`.

### D2. OpenAPI Business-Domain Summaries (No Internal Persistence Jargon)

- **Trigger & User Approval:** Audit of all IAM OpenAPI schema summaries (`[D2]`) identified internal `"Soft-delete ..."` wording in `pos-device-pairing-schemas.ts`, `customer-iam-schemas.ts`, and `iam-role-schemas.ts`.
- **Approved Design:** Keep OpenAPI `summary` fields strictly focused on business behavior (`Unpair the active POS terminal...`, `Remove a saved delivery address`, `Delete a custom role...`) while retaining soft-delete persistence internally.

### D3. Active Direct Permission Overrides Hydrated on `GET /api/pos/staff`

- **Trigger & User Approval:** Revisiting `/pos/team/$staffId` after saving direct `ALLOW`/`DENY` overrides showed cards resetting to `Role (Off)` because `GET /api/pos/staff` omitted active rows from `"StaffDirectPermission"` (`[D3]`).
- **Approved Design:** Batch-load active `"StaffDirectPermission"` rows (`StaffDirectPermissionTable.activeOnly()`) in `ListPosStaffQueryHandler`, return `directRules: [{ permission, effect }]` per branch assignment, and hydrate `StaffEditSection` overrides on load while resetting the sticky consent bar and Save button after each successful save.

### D4. Standardized 6-Digit Staff PINs & Centralized Numeric Sanitizers

- **Trigger & User Approval:** Testing PIN login and PIN reset screens (`[D4]`) revealed a mismatch (4-dot placeholder on `/pos/login` vs. 6-slot `InputOTP` on setup/reset) and scattered digit-filtering logic.
- **Approved Design:** Standardize frontend PIN entry on **6 digits** (`STAFF_PIN_LENGTH = 6`) across `/pos/login` (`StaffPinKeypad` with 6 visual slots and automatic PIN clearing whenever Staff ID changes) and `InputOTP` setup/reset cards via centralized `apps/frontend/src/lib/numeric-input.ts` (`NUMERIC_OTP_PATTERN`, `sanitizeDigits`, `isValidStaffPin`), while keeping backend validation compatible with `4–6` digits.

### D5. Remove Duplicate `SelfPinInlineCard` & Defer Self-Service Profile/Address (No DB Change)

- **Trigger & User Approval:** Review of `/pos/team` (`[D5]`) flagged `SelfPinInlineCard` ("My POS Keypad PIN") as redundant clutter lacking personal profile fields (name, email, phone, address) and a Cancel action.
- **Approved Design:** Remove `SelfPinInlineCard` from `team-directory-view.tsx` (staff with `staff:manage` manage their own Staff Code & PIN via their `/pos/team/$staffId` screen, which includes **Reset PIN / Cancel**). Do **not** alter the database schema; record personal street address and a self-service profile route (`/pos/profile` + `PATCH /api/pos/staff/me`) as an explicit deferred marker for a future ADR.

### D6. Staff Profile, 5 Regional Identity Proof Slots & `/api/me` Name Resolution

- **Trigger & User Approval:** User requested full staff HR profile and regional identity proof support (`[D6]`) covering legal `fullName`, POS floor `preferredName`, `primaryPhone`, `secondaryPhone`, `whatsappNumber`, `primaryAddress`, `secondaryAddress`, `avatarUrl`, and up to 5 regional ID proofs (Work Permit, Driving Licence, Proof of Address, UK NI Number, Passport, CNIC).
- **Approved Design:**
  - Migration `020_brand_staff_profile_and_id_proofs.sql` renamed `"BrandStaff"."name"` to `"fullName"` and added `"preferredName"`, `"primaryPhone"`, `"secondaryPhone"`, `"whatsappNumber"`, `"primaryAddress"`, `"secondaryAddress"`, `"avatarUrl"`, and 5 typed relational pairs (`"idProofName1..5"`, `"idProofValue1..5"`).
  - `StaffMemberAggregate` models `idProofs` as a normalized 5-slot array (`mergeStaffIdProofs`) so sparse single-slot updates on `PATCH /api/pos/staff/{staffId}` preserve unmentioned slots without overwriting existing proofs.
  - `GET /api/me` exposes `name: staff.preferredName ?? staff.fullName` alongside `fullName` and `preferredName` for live POS headers and self-profile forms without bloating 12-hour JWT shift claims.

### D7. Pluggable File Storage Strategy & Factory (`LocalDiskStorageAdapter` & `S3CompatibleStorageAdapter`)

- **Trigger & User Approval:** User requested binary avatar and ID proof scan uploads (`JPG`, `PNG`, `WEBP`, `PDF`, max 10 MB) backed by an extensible storage abstraction (`[D7]`) that runs locally on disk in dev and switches via `.env` (`STORAGE_DRIVER=local|s3`) to S3-compatible object storage (AWS S3 / Vodafone Cloud Object Storage) in production.
- **Approved Design:** Implemented `FileStoragePort` (GoF **Strategy** + **Factory** `createFileStoragePort`) in `apps/backend/src/config/storage/` with `LocalDiskStorageAdapter` (serving `/uploads/*` with path-traversal protection) and `S3CompatibleStorageAdapter`, exposed via `POST /api/pos/staff/upload` and `DELETE /api/pos/staff/upload`, with automatic stale-file cleanup in `UpdatePosStaffProfileCommandHandler`.

### D8. Self-Role Modification Guard & Brand Owner Protection (`403`)

- **Trigger & User Approval:** Security review (`[D8]`) required preventing managers from escalating/altering their own branch role or direct permissions and protecting `BRAND_OWNER` / `OWNER` accounts from unauthorized role downgrades.
- **Approved Design:** Enforced `SELF_ACCESS_MODIFICATION_FORBIDDEN` (`403`) and `OWNER_ROLE_PROTECTED` (`403`) in `AssignStaffBranchAccessCommandHandler` and `StaffMemberAggregate`, mirrored in the frontend `StaffBranchAccessCard` (`isAccessLocked`).

### D9. Linear Bento + GitHub Single-Column Staff Profile UI, Interactive Header Avatar & Validated ID Proof Viewer

- **Trigger & User Approval:** Iterative UI reviews of `/pos/team/$staffId` and `/pos/team/new` (`[D9]`) refined the layout into industry-standard patterns (Linear soft bento sub-cards + GitHub single-input-per-row `max-w-xl` fields with per-field helper captions, UK placeholders, top-right interactive avatar with corner camera badge and full-photo preview, `AppToaster` 10s bottom-right Sonner wrapper, and `sanitizePhoneInput`).
- **Approved Design:**
  - Top-level card 1 (`Staff Profile & Regional IDs`, open by default) embeds the interactive avatar in `CardAction` and organizes fields into 4 Linear bento sub-cards (`Identity & Floor Display`, `Contact Numbers`, `Residential Addresses`, `Regional Identity Proofs`).
  - `StaffIdProofsSection` enforces single-draft editing (disabling `+ Add ID Proof` and outer `Save` while an unsaved or incomplete draft is open), locks uploaded files against manual URL edits, and collapses saved proofs into clickable document links with inline image/PDF preview.
  - Both Profile and Role/Rights cards display removable **Pending Update Pills** (`×` to undo individual edits) alongside **Cancel** (revert all) and **Save**.

### D10. Domain-Grouped Permission Guidance, Risk Tier Guide & Active/Denied Summary

- **Trigger & User Approval:** User requested plain-English guidance (`[D10]`) across both Role Creation and Staff Override screens explaining each domain section, each of the 4 risk tiers (`Governance`, `Financial Impact`, `Guardrailed`, `Standard`), and each right's _"What it means"_ + _"Operational & financial effect"_ with bold, italic, green, and red highlights.
- **Approved Design:** Added `DOMAIN_GROUP_DESCRIPTIONS` and structured `TENANT_PERMISSION_GUIDANCE` spans in `permission-governance.ts` rendered by `PermissionCatalogMatrix`, paired with `RiskTierGuideBlock` and `ActiveAndDeniedSummary` (`Effective Allowed` vs. `Explicitly Denied`) in `StaffBranchAccessCard`.

### D11. Ownership vs. Operational Roles Separation & Full Single-Site Operational Role Seeding

- **Trigger & User Approval:** User identified during UI review (`[D11]`) that single-site restaurants also need the full operational role set (`OPERATIONAL_MANAGER`, `BRANCH_MANAGER`, `SHIFT_SUPERVISOR`, `CASHIER`, `KITCHEN_STAFF`, `STAFF`), and that `OWNER` / `BRAND_OWNER` is a high-sensitivity billing/governance principal that must **not** appear as a routine clickable role pill in staff role assignment (requiring a dedicated Owner-only elevation/co-owner flow instead).
- **Approved Design:**
  - Updated `resolveTenantBootstrapPlan` (`brand/domain/tenant-bootstrap-strategy.ts`) and seed SQL so single-site brands receive the full operational role hierarchy alongside `OWNER`.
  - Exclude `OWNER` and `BRAND_OWNER` from routine `PATCH /api/pos/staff/{staffId}/branch-access` assignment in `AssignStaffBranchAccessCommandHandler` (`OWNER_ASSIGNMENT_REQUIRES_ELEVATION` `403`) and filter them out of routine branch role pills in `StaffBranchAccessCard` / `CreateStaffCard`, exposing a dedicated Owner-only co-owner elevation flow.

### D12. Staff `designation` Column Addition

- **Trigger & User Approval:** User noted (`[D12]`) adding an optional `designation` / job title column (e.g., `Head Chef`, `Floor Lead`, `Delivery Coordinator`) on `"BrandStaff"` alongside PBAC permissions, deferred to the next backend/DB pass so all backend/DB test updates happen together.
- **Approved Design:** Added nullable `"designation" VARCHAR(80)` to `"BrandStaff"` in migration `019_terminal_telemetry_station_number_and_soft_delete.sql`, updated `04_pbac_roles_staff.sql`, and propagated through `StaffMemberAggregate`, `UpdatePosStaffProfileCommandHandler`, `CreatePosStaffCommandHandler`, `ListPosStaffQueryHandler`, OpenAPI schemas, and `StaffPersonalInfoSection`.

## 3. Verified Implementation Summary

- **Backend Bounded Contexts Impacted:** `iam`, `brand`, `core`, `config/storage`
- **Frontend Modules Impacted:** `features/pos-team`, `components/ui/app-toaster.tsx`, `components/ui/input-group.tsx`, `api/types.ts`, `lib/app-routes.ts`, `lib/api-routes.ts`, `lib/permissions.ts`, `lib/device-telemetry.ts`, `lib/numeric-input.ts`, `lib/dev-reset.ts`, `routes/__root.tsx`, `routes/pos/_authenticated.tsx`, `routes/pos/login.tsx`, `routes/pos/_authenticated/team.*.tsx`, `components/pos/auth/terminal-activation-gate.tsx`, `components/pos/auth/staff-pin-keypad.tsx`
- **Installed Packages:** `@capacitor/device@^9.0.3`, `input-otp@^1.5.0`, `ua-parser-js@^2.0.11`, `zod@^4.6.7`, and `shadcn` (`aria-luma`) `checkbox`, `collapsible`, `input-group`, `input-otp`, `sonner`, `switch`.
- **Completed & Verified Across All Packages:**
  - **Database (`@foodapp/db`):** Consolidated migration `019_terminal_telemetry_station_number_and_soft_delete.sql` (station numbering, device telemetry, soft-delete unpairing, risk tiers, staff profiles, 5 regional ID proof slots, `designation`, `suspendedAt`, `suspendedBy`, `suspensionReason`, and partial unique index on `(brandId, staffCode) WHERE deletedAt IS NULL`); single-owner (`BRAND_OWNER` + `brand:ownership`) & full operational role hierarchy (`BRAND_ADMIN`, `OPERATIONAL_MANAGER`, `BRANCH_MANAGER`, `SHIFT_SUPERVISOR`, `CASHIER`, `KITCHEN_STAFF`, `STAFF`); `BrandPermission` (19 assignable permissions) vs. `BrandOwnerPermission` (20 permissions including `brand:ownership`).
  - **Backend (`@foodapp/backend`):** Single-owner invariant & `BRAND_ADMIN` owner-only delegation policy (`staff-access-policy.ts`); staff lifecycle (`suspend`, `reinstate` -> `StaffReinstated`, `offboard` -> `StaffOffboarded` projecting `sqlSoftDelete` in persistence while keeping REST `DELETE /api/pos/staff/{staffId}`); `GET /api/pos/roles/permissions`; Redis-backed `TerminalActiveStaffTracker` (`pos:device:active-staff:{deviceId}`) surfacing live signed-in staff per terminal; **all 50/50 Vitest test suites passing** and OpenAPI exported (`contracts/open-api.json`).
  - **Frontend (`@foodapp/frontend`):** Regenerated OpenAPI client (`pnpm api:generate`); Linear bento profile & onboarding sub-cards with GitHub single-column `max-w-xl` fields and per-field descriptions; immutable `staffCode` once assigned + shadcn `InputGroup` inline `Pencil`/`X` toggle during onboarding; authority-sorted operational role cards (`BRAND_ADMIN` first with `Executive` / `Security & Admin` / `Financial` / `Guardrailed` / `Standard` badges, `Custom` pill, and right-aligned perm counts); `StaffPinResetCard` & `RoleEditorView` with amber **Pending Updates** pill bars and per-item Undo; `StaffSuspendCard` (Suspend / Reinstate / Offboard); `TeamDirectoryView` with `Active Only` / `Include Suspended` filter; `TerminalsManagementView` with live `Signed in: Name (#Code)` badges and collapsible `HardwareProvisioningCard`; POS topbar circular staff avatar icon; live `GET /api/me` permission sync on refresh in `pos/_authenticated.tsx`; floating `ScrollToTopButton`; dev-only `wipeBrowserDebugState()`; **`pnpm build`**, **`pn fixed` (0 errors, 0 warnings)**, and **`pnpm cap:sync`** verified.

## 4. System Impact & Architectural Consequences

- **Unified Brand PBAC & Single-Owner Invariant:** `BrandOwnerPermission` (`20` keys including `brand:ownership`) and `BrandPermission` (`19` delegable keys) strictly separate the single protected `BRAND_OWNER` billing/legal principal from `BRAND_ADMIN` and operational branch roles, preventing privilege escalation via role templates or direct overrides.
- **Ubiquitous Domain Language vs. Persistence Isolation:** Domain aggregates, events, and handlers speak pure HR/IAM lifecycle verbs (`provision`, `suspend`, `reinstate`, `offboard`), REST endpoints remain standard noun-based resources (`POST /api/pos/staff`, `DELETE /api/pos/staff/{staffId}`), and soft-delete (`deletedAt`) stays encapsulated inside persistence projections (`StaffOffboardedEventHandler`).
- **Live Session & Terminal Visibility:** Syncing `GET /api/me` into `authStore` on navigation/refresh ensures granted or revoked permissions take effect immediately without requiring re-login, while `TerminalActiveStaffTracker` provides real-time branch visibility into which staff member is signed into each paired terminal.
## 5. Session Minutes & Discussion Log (Immutable — Append-Only)

### ADR Creation

- **[Q1]** Decomposed monolithic `team.tsx` into dedicated `/pos/team/*` sub-routes with a Left Settings Rail, centralized route/API/permission registries, GoF patterns, and an inline sticky High-Risk Consent Bar.
- **[Q2]** Added 4-digit branch station numbering (`0001`–`9999`) with zero-regex validation and debounced `GET /api/pos/devices/station-availability` live checks.
- **[Q3]** Adopted `@capacitor/device` and `ua-parser-js` via `DeviceTelemetryAdapter` populating typed relational columns (`hardwareId`, `hardwarePlatform`, `deviceModel`, `pairedIpAddress`, `assetTag`).
- **[Q4]** Enforced `pos:devices:pair` and soft-delete unpairing on `POST /api/pos/device/unpair` with an inline two-step confirmation bar in `_authenticated.tsx`.

### Implementation

- **[D1]** Implemented extensible `"PermissionRiskLevel"` lookup table (`ROUTINE`, `GUARDRAILED`, `FINANCIAL`, `GOVERNANCE`) in migration `019` and `GetAssignablePermissionsQueryHandler`.
- **[D2]** Removed internal `"Soft-delete ..."` wording from IAM OpenAPI route summaries (`pos-device-pairing-schemas.ts`, `customer-iam-schemas.ts`, `iam-role-schemas.ts`).
- **[D3]** Added active `directRules` (`StaffDirectPermissionTable`) to `GET /api/pos/staff` so saved `ALLOW`/`DENY` overrides hydrate on revisit, and reset the consent bar and Save button immediately after saving.
- **[D4]** Standardized frontend PIN entry on 6 digits (`StaffPinKeypad` with 6 visual slots and automatic PIN clearing on Staff ID change) and centralized digit sanitization in `src/lib/numeric-input.ts`.
- **[D5]** User requested removing `SelfPinInlineCard` from `/pos/team` (redundant with `/pos/team/$staffId` PIN reset and missing personal profile fields/Cancel) and explicitly instructed not to modify the database—recording personal address and self-service profile editing as deferred markers.
- **[D6]** Added migration `020_brand_staff_profile_and_id_proofs.sql` (`fullName`, `preferredName`, `primaryPhone`, `secondaryPhone`, `whatsappNumber`, `primaryAddress`, `secondaryAddress`, `avatarUrl`, `idProofName1..5`, `idProofValue1..5`), sparse 5-slot `mergeStaffIdProofs` updates on `StaffMemberAggregate`, and `fullName`/`preferredName` on `GET /api/me`.
- **[D7]** Implemented pluggable `FileStoragePort` (`LocalDiskStorageAdapter` + `S3CompatibleStorageAdapter` + `createFileStoragePort`) with `POST/DELETE /api/pos/staff/upload` and automatic stale-file deletion on profile updates.
- **[D8]** Enforced `SELF_ACCESS_MODIFICATION_FORBIDDEN` (`403`) and `OWNER_ROLE_PROTECTED` (`403`) in `AssignStaffBranchAccessCommandHandler` and verified all 49/49 backend Vitest suites (`155/155` tests) passing.
- **[D9]** Redesigned `/pos/team/$staffId` and `/pos/team/new` with `AppToaster` (10s Sonner wrapper), Linear bento profile sub-cards, GitHub single-column `max-w-xl` inputs with UK placeholders, top-right interactive avatar in `CardAction` with full-photo preview, validated 0..5 `StaffIdProofsSection` with inline image/PDF preview, and removable **Pending Update Pills** (`×`) + `Cancel` buttons.
- **[D10]** Added domain section descriptions, 4-tier Risk Guide, `Effective Allowed` vs. `Explicitly Denied` summaries, and styled bold/italic/green/red _"What it means"_ + _"Operational & financial effect"_ spans in `PermissionCatalogMatrix`.
- **[D11]** Agreed to seed full operational roles for single-site restaurants too and exclude `OWNER`/`BRAND_OWNER` from routine role assignment in favor of a dedicated Owner-only co-owner flow in the next pass.
- **[D12]** Agreed to add nullable `designation` on `BrandStaff` end-to-end in the next backend/DB pass before final verification.
- **[D13]** Completed migration `021_staff_designation_and_suspension.sql` (`designation`, `suspendedAt`, `suspendedBy`, `suspensionReason`, active-only `staffCode` unique index), unified PBAC types (`BrandPermission` / `BrandOwnerPermission`, `GET /api/pos/roles/permissions`), single-owner + `BRAND_ADMIN` policy (`staff-access-policy.ts`), and HR domain lifecycle (`suspend`, `reinstate` -> `StaffReinstated`, `offboard` -> `StaffOffboarded`).
- **[D14]** Implemented Redis-backed `TerminalActiveStaffTracker` (`GET /api/pos/devices` `activeStaff`) and cleaned up `TerminalsManagementView` + `HardwareProvisioningCard` (removing internal telemetry noise and redundant station-type toggles, wrapping hardware requests in `CollapsiblePanelCard`).
- **[D15]** Aligned `StaffCreateCard`, `StaffPinResetCard`, `RoleEditorView`, and `StaffPersonalInfoSection` with Linear bento + GitHub single-column layouts, immutable post-assignment `staffCode` with shadcn `InputGroup` inline toggle, authority-ordered role cards with `Custom` and severity badges, amber Pending Updates pill bars, POS topbar staff avatar icon, equidistant icon-only mobile nav, and `ScrollToTopButton`.
- **[D16]** Wired live `GET /api/me` permission/role synchronization into `pos/_authenticated.tsx` so `Ctrl+Refresh` immediately reflects permission grants/revocations without re-authentication; verified `pnpm test:be` (50/50 suites), `pnpm build`, `pn fixed` (0 errors, 0 warnings), and `pnpm cap:sync`.
