-- 1. ADD MISSING FOREIGN KEYS ON LEDGER, ORDER LINE ITEMS & LOYALTY ISSUER BRAND
ALTER TABLE "FinancialLedger"
DROP CONSTRAINT IF EXISTS fk_ledger_brand;


ALTER TABLE "FinancialLedger"
ADD CONSTRAINT fk_ledger_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE RESTRICT NOT VALID;


ALTER TABLE "FinancialLedger" VALIDATE CONSTRAINT fk_ledger_brand;


ALTER TABLE "OrderLineItem"
DROP CONSTRAINT IF EXISTS fk_line_menuitem;


ALTER TABLE "OrderLineItem"
ADD CONSTRAINT fk_line_menuitem FOREIGN KEY ("menuItemId") REFERENCES "MenuItem" ("id") ON DELETE SET NULL NOT VALID;


ALTER TABLE "OrderLineItem" VALIDATE CONSTRAINT fk_line_menuitem;


ALTER TABLE "LoyaltyLedger"
DROP CONSTRAINT IF EXISTS fk_loyalty_issuer_brand;


ALTER TABLE "LoyaltyLedger"
ADD CONSTRAINT fk_loyalty_issuer_brand FOREIGN KEY ("issuerBrandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "LoyaltyLedger" VALIDATE CONSTRAINT fk_loyalty_issuer_brand;


-- 2. ADD FOREIGN KEYS ON CATALOG BRANCH PROJECTION, CUSTOMER FAVORITES & POS DEVICES
ALTER TABLE "CatalogBranchProjection"
DROP CONSTRAINT IF EXISTS fk_cbp_branch;


ALTER TABLE "CatalogBranchProjection"
ADD CONSTRAINT fk_cbp_branch FOREIGN KEY ("branchId") REFERENCES "BrandBranch" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "CatalogBranchProjection" VALIDATE CONSTRAINT fk_cbp_branch;


ALTER TABLE "CatalogBranchProjection"
DROP CONSTRAINT IF EXISTS fk_cbp_brand;


ALTER TABLE "CatalogBranchProjection"
ADD CONSTRAINT fk_cbp_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "CatalogBranchProjection" VALIDATE CONSTRAINT fk_cbp_brand;


ALTER TABLE "CustomerFavorite"
DROP CONSTRAINT IF EXISTS fk_cust_fav_branch;


ALTER TABLE "CustomerFavorite"
ADD CONSTRAINT fk_cust_fav_branch FOREIGN KEY ("branchId") REFERENCES "BrandBranch" ("id") ON DELETE SET NULL NOT VALID;


ALTER TABLE "CustomerFavorite" VALIDATE CONSTRAINT fk_cust_fav_branch;


ALTER TABLE "PosTerminalDevice"
DROP CONSTRAINT IF EXISTS fk_posdevice_revokedby;


ALTER TABLE "PosTerminalDevice"
ADD CONSTRAINT fk_posdevice_revokedby FOREIGN KEY ("revokedBy") REFERENCES "BrandStaff" ("id") ON DELETE SET NULL NOT VALID;


ALTER TABLE "PosTerminalDevice" VALIDATE CONSTRAINT fk_posdevice_revokedby;


-- 3. STANDARDIZE "MenuSelectionMode" ON DOMAIN-DRIVEN OPT-OUT / OPT-IN SEMANTICS:
--    - OPT_OUT_DEFAULT: Every brand-wide menu item (branchId IS NULL) appears on the branch
--      menu automatically unless the branch creates a BranchMenuOverride with isIncluded = FALSE.
--    - OPT_IN_ONLY: Brand-wide menu items are hidden by default; a branch only serves its own
--      branch-local items (branchId = branch.id) plus brand items explicitly opted in via
--      BranchMenuOverride with isIncluded = TRUE.
ALTER TABLE "BrandBranch"
ALTER COLUMN "menuSelectionMode"
DROP DEFAULT;


ALTER TABLE "CatalogBranchProjection"
ALTER COLUMN "menuSelectionMode"
DROP DEFAULT;


ALTER TABLE "BrandBranch"
ALTER COLUMN "menuSelectionMode" TYPE TEXT USING "menuSelectionMode"::TEXT;


ALTER TABLE "CatalogBranchProjection"
ALTER COLUMN "menuSelectionMode" TYPE TEXT USING "menuSelectionMode"::TEXT;


UPDATE "BrandBranch"
SET
  "menuSelectionMode" = CASE
    WHEN "menuSelectionMode" = 'SELECTED_ITEMS_ONLY' THEN 'OPT_IN_ONLY'
    ELSE 'OPT_OUT_DEFAULT'
  END;


UPDATE "CatalogBranchProjection"
SET
  "menuSelectionMode" = CASE
    WHEN "menuSelectionMode" = 'SELECTED_ITEMS_ONLY' THEN 'OPT_IN_ONLY'
    ELSE 'OPT_OUT_DEFAULT'
  END;


DROP TYPE IF EXISTS "MenuSelectionMode" CASCADE;


CREATE TYPE "MenuSelectionMode" AS ENUM('OPT_OUT_DEFAULT', 'OPT_IN_ONLY');


ALTER TABLE "BrandBranch"
ALTER COLUMN "menuSelectionMode" TYPE "MenuSelectionMode" USING "menuSelectionMode"::"MenuSelectionMode",
ALTER COLUMN "menuSelectionMode"
SET DEFAULT 'OPT_OUT_DEFAULT';


ALTER TABLE "CatalogBranchProjection"
ALTER COLUMN "menuSelectionMode" TYPE "MenuSelectionMode" USING "menuSelectionMode"::"MenuSelectionMode",
ALTER COLUMN "menuSelectionMode"
SET DEFAULT 'OPT_OUT_DEFAULT';
