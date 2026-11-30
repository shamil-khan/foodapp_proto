-- 1. ALLOW BRAND-PROVISIONED STAFF WITHOUT PERSONAL EMAIL & ADD PER-BRAND USERNAME + PHONE
ALTER TABLE "RestaurantStaff"
ALTER COLUMN "email"
DROP NOT NULL;


ALTER TABLE "RestaurantStaff"
ADD COLUMN IF NOT EXISTS "username" TEXT,
ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT,
ADD COLUMN IF NOT EXISTS "phoneVerified" BOOLEAN NOT NULL DEFAULT FALSE;


UPDATE "RestaurantStaff"
SET
  "username" = lower(split_part("email", '@', 1))
WHERE
  "username" IS NULL
  AND "email" IS NOT NULL;


CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_restaurant_username_active ON "RestaurantStaff" ("restaurantId", "username")
WHERE
  "deletedAt" IS NULL
  AND "username" IS NOT NULL;
