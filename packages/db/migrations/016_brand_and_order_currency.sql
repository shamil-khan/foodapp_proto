-- 1. ADD EXPLICIT COUNTRY & CURRENCY COLUMNS TO "Brand" (NO SQL DEFAULTS OR LOCKS)
ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "countryCode" VARCHAR(2),
ADD COLUMN IF NOT EXISTS "currencyCode" VARCHAR(3);


UPDATE "Brand"
SET
  "countryCode" = 'GB'
WHERE
  "countryCode" IS NULL;


UPDATE "Brand"
SET
  "currencyCode" = 'GBP'
WHERE
  "currencyCode" IS NULL;


ALTER TABLE "Brand"
ALTER COLUMN "countryCode"
SET NOT NULL,
ALTER COLUMN "currencyCode"
SET NOT NULL;


CREATE INDEX IF NOT EXISTS idx_brand_country_active ON "Brand" ("countryCode")
WHERE
  "deletedAt" IS NULL;


-- 2. ADD FROZEN CURRENCY COLUMN TO "Order" (NO SQL DEFAULT)
ALTER TABLE "Order"
ADD COLUMN IF NOT EXISTS "currencyCode" VARCHAR(3);


UPDATE "Order" o
SET
  "currencyCode" = b."currencyCode"
FROM
  "BrandBranch" br
  JOIN "Brand" b ON b."id" = br."brandId"
WHERE
  o."branchId" = br."id"
  AND o."currencyCode" IS NULL;


ALTER TABLE "Order"
ALTER COLUMN "currencyCode"
SET NOT NULL;


-- 3. ADD COUNTRY & CURRENCY COLUMNS TO "CatalogBranchProjection" FOR STOREFRONT DISCOVERY
ALTER TABLE "CatalogBranchProjection"
ADD COLUMN IF NOT EXISTS "countryCode" VARCHAR(2),
ADD COLUMN IF NOT EXISTS "currencyCode" VARCHAR(3);


UPDATE "CatalogBranchProjection" p
SET
  "countryCode" = b."countryCode",
  "currencyCode" = b."currencyCode"
FROM
  "Brand" b
WHERE
  p."brandId" = b."id"
  AND (
    p."countryCode" IS NULL
    OR p."currencyCode" IS NULL
  );


ALTER TABLE "CatalogBranchProjection"
ALTER COLUMN "countryCode"
SET NOT NULL,
ALTER COLUMN "currencyCode"
SET NOT NULL;


CREATE INDEX IF NOT EXISTS idx_catalog_branch_proj_country ON "CatalogBranchProjection" ("countryCode")
WHERE
  "deletedAt" IS NULL;
