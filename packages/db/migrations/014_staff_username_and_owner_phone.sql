-- 1. ALLOW BRAND-PROVISIONED STAFF WITHOUT PERSONAL EMAIL & ADD PER-BRAND USERNAME + PHONE
ALTER TABLE "BrandStaff"
ALTER COLUMN "email"
DROP NOT NULL;


ALTER TABLE "BrandStaff"
ADD COLUMN IF NOT EXISTS "username" TEXT,
ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT,
ADD COLUMN IF NOT EXISTS "phoneVerified" BOOLEAN NOT NULL DEFAULT FALSE;


UPDATE "BrandStaff"
SET
  "username" = lower(split_part("email", '@', 1))
WHERE
  "username" IS NULL
  AND "email" IS NOT NULL;


CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_brand_username_active ON "BrandStaff" ("brandId", "username")
WHERE
  "deletedAt" IS NULL
  AND "username" IS NOT NULL;
