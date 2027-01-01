-- Rename Menu* domain tables, enums, columns, constraints, and indexes to Catalog*
-- Preserves all historical migrations (001..020) without mutating applied SQL files.

-- 1. Rename MenuSelectionMode enum -> CatalogSelectionMode
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MenuSelectionMode')
     AND NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CatalogSelectionMode') THEN
    ALTER TYPE "MenuSelectionMode" RENAME TO "CatalogSelectionMode";
  END IF;
END $$;

-- 2. Rename MenuItem -> CatalogItem & fk_menuitem_branch -> fk_catalogitem_branch
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'MenuItem') THEN
    ALTER TABLE "MenuItem" RENAME TO "CatalogItem";
  END IF;
END $$;

ALTER INDEX IF EXISTS idx_menuitem_active RENAME TO idx_catalogitem_active;
ALTER INDEX IF EXISTS idx_menuitem_ingredient_tags RENAME TO idx_catalogitem_ingredient_tags;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_menuitem_branch') THEN
    ALTER TABLE "CatalogItem" RENAME CONSTRAINT fk_menuitem_branch TO fk_catalogitem_branch;
  END IF;
END $$;

-- 3. Rename ItemModifier.menuItemId -> catalogItemId
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'ItemModifier' AND column_name = 'menuItemId'
  ) THEN
    ALTER TABLE "ItemModifier" RENAME COLUMN "menuItemId" TO "catalogItemId";
  END IF;
END $$;

-- 4. Rename OrderLineItem.menuItemId -> catalogItemId & fk_line_menuitem -> fk_line_catalogitem
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'OrderLineItem' AND column_name = 'menuItemId'
  ) THEN
    ALTER TABLE "OrderLineItem" RENAME COLUMN "menuItemId" TO "catalogItemId";
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_line_menuitem') THEN
    ALTER TABLE "OrderLineItem" RENAME CONSTRAINT fk_line_menuitem TO fk_line_catalogitem;
  END IF;
END $$;

-- 5. Rename BranchMenuOverride -> BranchCatalogOverride & menuItemId -> catalogItemId
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'BranchMenuOverride') THEN
    ALTER TABLE "BranchMenuOverride" RENAME TO "BranchCatalogOverride";
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'BranchCatalogOverride' AND column_name = 'menuItemId'
  ) THEN
    ALTER TABLE "BranchCatalogOverride" RENAME COLUMN "menuItemId" TO "catalogItemId";
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_bmo_branch') THEN
    ALTER TABLE "BranchCatalogOverride" RENAME CONSTRAINT fk_bmo_branch TO fk_bco_branch;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_bmo_menuitem') THEN
    ALTER TABLE "BranchCatalogOverride" RENAME CONSTRAINT fk_bmo_menuitem TO fk_bco_catalogitem;
  END IF;
END $$;

ALTER INDEX IF EXISTS uq_bmo_branch_item_active RENAME TO uq_bco_branch_item_active;

-- 6. Rename MenuSnapshot -> CatalogSnapshot
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'MenuSnapshot') THEN
    ALTER TABLE "MenuSnapshot" RENAME TO "CatalogSnapshot";
  END IF;
END $$;

ALTER INDEX IF EXISTS idx_menusnapshot_active RENAME TO idx_catalogsnapshot_active;

-- 7. Rename BrandBranch.menuSelectionMode & CatalogBranchProjection.menuSelectionMode -> catalogSelectionMode
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'BrandBranch' AND column_name = 'menuSelectionMode'
  ) THEN
    ALTER TABLE "BrandBranch" RENAME COLUMN "menuSelectionMode" TO "catalogSelectionMode";
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'CatalogBranchProjection' AND column_name = 'menuSelectionMode'
  ) THEN
    ALTER TABLE "CatalogBranchProjection" RENAME COLUMN "menuSelectionMode" TO "catalogSelectionMode";
  END IF;
END $$;
