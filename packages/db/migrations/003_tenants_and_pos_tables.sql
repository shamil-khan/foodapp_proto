DROP TYPE IF EXISTS "PaymentPolicy" CASCADE;


CREATE TYPE "PaymentPolicy" AS ENUM(
  'INSTANT_SPLIT',
  'CENTRAL_ESCROW',
  'CASH_FOCUS'
);


CREATE TABLE IF NOT EXISTS "Brand" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "name" TEXT NOT NULL,
  "vatNumber" TEXT,
  "companyHouseNumber" TEXT,
  "foodHygieneRating" INT DEFAULT 5 CHECK (
    "foodHygieneRating" >= 0
    AND "foodHygieneRating" <= 5
  ),
  "defaultPrepTimeMinutes" INT NOT NULL DEFAULT 15,
  "payoutFrequency" TEXT NOT NULL DEFAULT 'WEEKLY',
  "isActiveOverride" BOOLEAN NOT NULL DEFAULT TRUE,
  "platformFeeRate" NUMERIC(5, 2) NOT NULL DEFAULT 15.00,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);


ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "vatNumber" TEXT;


ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "companyHouseNumber" TEXT;


ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "foodHygieneRating" INT DEFAULT 5;


ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "defaultPrepTimeMinutes" INT NOT NULL DEFAULT 15;


ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "payoutFrequency" TEXT NOT NULL DEFAULT 'WEEKLY';


ALTER TABLE "Brand"
ADD COLUMN IF NOT EXISTS "isActiveOverride" BOOLEAN NOT NULL DEFAULT TRUE;


CREATE TABLE IF NOT EXISTS "BrandLayout" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID UNIQUE NOT NULL,
  "templateId" TEXT NOT NULL,
  "primaryColor" TEXT NOT NULL DEFAULT '#FF5733',
  "bannerUrl" TEXT,
  "customConfig" JSONB NOT NULL DEFAULT '{}'
);


CREATE TABLE IF NOT EXISTS "PaymentConfig" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID UNIQUE NOT NULL,
  "routingPolicy" "PaymentPolicy" NOT NULL DEFAULT 'CENTRAL_ESCROW',
  "merchantToken" TEXT
);


CREATE TABLE IF NOT EXISTS "BrandStaff" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL,
  "email" TEXT UNIQUE NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS "DiningTable" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL,
  "tableNumber" TEXT NOT NULL,
  "zoneName" TEXT NOT NULL DEFAULT 'Main Hall',
  "seatCapacity" INT NOT NULL DEFAULT 4,
  "activeQrSessionToken" TEXT UNIQUE,
  "isOccupied" BOOLEAN NOT NULL DEFAULT FALSE
);


ALTER TABLE "BrandLayout"
DROP CONSTRAINT IF EXISTS fk_layout_brand;


ALTER TABLE "BrandLayout"
ADD CONSTRAINT fk_layout_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "BrandLayout" VALIDATE CONSTRAINT fk_layout_brand;


ALTER TABLE "PaymentConfig"
DROP CONSTRAINT IF EXISTS fk_payment_brand;


ALTER TABLE "PaymentConfig"
ADD CONSTRAINT fk_payment_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "PaymentConfig" VALIDATE CONSTRAINT fk_payment_brand;


ALTER TABLE "BrandStaff"
DROP CONSTRAINT IF EXISTS fk_staff_brand;


ALTER TABLE "BrandStaff"
ADD CONSTRAINT fk_staff_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "BrandStaff" VALIDATE CONSTRAINT fk_staff_brand;


ALTER TABLE "DiningTable"
DROP CONSTRAINT IF EXISTS fk_table_brand;


ALTER TABLE "DiningTable"
ADD CONSTRAINT fk_table_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "DiningTable" VALIDATE CONSTRAINT fk_table_brand;
