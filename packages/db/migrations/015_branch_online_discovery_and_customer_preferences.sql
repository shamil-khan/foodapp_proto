-- 1. ADD COUNTY & SERVES_ONLINE TO RESTAURANT BRANCH FOR UK ONLINE DISCOVERY
ALTER TABLE "RestaurantBranch"
ADD COLUMN IF NOT EXISTS "county" TEXT,
ADD COLUMN IF NOT EXISTS "servesOnline" BOOLEAN NOT NULL DEFAULT TRUE;


CREATE INDEX IF NOT EXISTS idx_branch_online_discovery ON "RestaurantBranch" (
  "servesOnline",
  "operationalStatus",
  "cityKey",
  "county"
)
WHERE
  "deletedAt" IS NULL
  AND "isActive" = TRUE;


-- 2. CUSTOMER SAVED DELIVERY ADDRESSES (CROSS-DEVICE SYNC FOR LOGGED-IN CUSTOMERS)
CREATE TABLE IF NOT EXISTS "CustomerAddress" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "userId" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "recipientName" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "county" TEXT,
  "postcodeSector" TEXT NOT NULL,
  "streetAddress" TEXT NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT FALSE,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


ALTER TABLE "CustomerAddress"
DROP CONSTRAINT IF EXISTS fk_cust_addr_user;


ALTER TABLE "CustomerAddress"
ADD CONSTRAINT fk_cust_addr_user FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "CustomerAddress" VALIDATE CONSTRAINT fk_cust_addr_user;


CREATE INDEX IF NOT EXISTS idx_customer_address_user_active ON "CustomerAddress" (
  "userId",
  "isDefault" DESC,
  "createdAt" DESC
)
WHERE
  "deletedAt" IS NULL;


-- 3. CUSTOMER SAVED SEARCHES (CAPPED AT 25 PER USER IN APPLICATION LAYER)
CREATE TABLE IF NOT EXISTS "CustomerSavedSearch" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "userId" UUID NOT NULL,
  "searchType" TEXT NOT NULL,
  "queryText" TEXT NOT NULL,
  "city" TEXT,
  "county" TEXT,
  "postcodeSector" TEXT,
  "tag" TEXT,
  "lastUsedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


ALTER TABLE "CustomerSavedSearch"
DROP CONSTRAINT IF EXISTS fk_cust_search_user;


ALTER TABLE "CustomerSavedSearch"
ADD CONSTRAINT fk_cust_search_user FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "CustomerSavedSearch" VALIDATE CONSTRAINT fk_cust_search_user;


CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_saved_search_active ON "CustomerSavedSearch" ("userId", "searchType", "queryText")
WHERE
  "deletedAt" IS NULL;


CREATE INDEX IF NOT EXISTS idx_customer_saved_search_recent ON "CustomerSavedSearch" ("userId", "lastUsedAt" DESC)
WHERE
  "deletedAt" IS NULL;


-- 4. CUSTOMER FAVORITES (ITEMS & BRANDS)
CREATE TABLE IF NOT EXISTS "CustomerFavorite" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "userId" UUID NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" UUID NOT NULL,
  "titleSnapshot" TEXT NOT NULL,
  "subtitleSnapshot" TEXT,
  "imageUrlSnapshot" TEXT,
  "brandHandle" TEXT,
  "branchId" UUID,
  "cityKey" TEXT,
  "branchKey" TEXT,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


ALTER TABLE "CustomerFavorite"
DROP CONSTRAINT IF EXISTS fk_cust_fav_user;


ALTER TABLE "CustomerFavorite"
ADD CONSTRAINT fk_cust_fav_user FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "CustomerFavorite" VALIDATE CONSTRAINT fk_cust_fav_user;


CREATE UNIQUE INDEX IF NOT EXISTS uq_customer_favorite_active ON "CustomerFavorite" ("userId", "targetType", "targetId")
WHERE
  "deletedAt" IS NULL;


CREATE INDEX IF NOT EXISTS idx_customer_favorite_user ON "CustomerFavorite" ("userId", "createdAt" DESC)
WHERE
  "deletedAt" IS NULL;
