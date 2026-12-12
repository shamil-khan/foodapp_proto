ALTER TABLE "BrandBranch"
ADD COLUMN IF NOT EXISTS "allowedCidrs" TEXT;


ALTER TABLE "BrandStaff"
ADD COLUMN IF NOT EXISTS "staffCode" VARCHAR(16),
ADD COLUMN IF NOT EXISTS "pinHash" TEXT;


CREATE UNIQUE INDEX IF NOT EXISTS uq_brandstaff_brand_staffcode_active ON "BrandStaff" ("brandId", "staffCode")
WHERE
  "deletedAt" IS NULL
  AND "staffCode" IS NOT NULL;


CREATE TABLE IF NOT EXISTS "PosTerminalDevice" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "deviceCode" VARCHAR(24) NOT NULL,
  "label" VARCHAR(80) NOT NULL,
  "terminalMode" VARCHAR(16) NOT NULL DEFAULT 'POS',
  "tokenHash" TEXT,
  "status" VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  "pairedByStaffId" UUID,
  "lastSeenAt" TIMESTAMP,
  "revokedAt" TIMESTAMP,
  "revokedBy" UUID,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


ALTER TABLE "PosTerminalDevice"
DROP CONSTRAINT IF EXISTS fk_posdevice_brand;


ALTER TABLE "PosTerminalDevice"
ADD CONSTRAINT fk_posdevice_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "PosTerminalDevice" VALIDATE CONSTRAINT fk_posdevice_brand;


ALTER TABLE "PosTerminalDevice"
DROP CONSTRAINT IF EXISTS fk_posdevice_branch;


ALTER TABLE "PosTerminalDevice"
ADD CONSTRAINT fk_posdevice_branch FOREIGN KEY ("branchId") REFERENCES "BrandBranch" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "PosTerminalDevice" VALIDATE CONSTRAINT fk_posdevice_branch;


ALTER TABLE "PosTerminalDevice"
DROP CONSTRAINT IF EXISTS fk_posdevice_staff;


ALTER TABLE "PosTerminalDevice"
ADD CONSTRAINT fk_posdevice_staff FOREIGN KEY ("pairedByStaffId") REFERENCES "BrandStaff" ("id") ON DELETE SET NULL NOT VALID;


ALTER TABLE "PosTerminalDevice" VALIDATE CONSTRAINT fk_posdevice_staff;


CREATE UNIQUE INDEX IF NOT EXISTS uq_posdevice_brand_code_active ON "PosTerminalDevice" ("brandId", "deviceCode")
WHERE
  "deletedAt" IS NULL;


CREATE UNIQUE INDEX IF NOT EXISTS uq_posdevice_tokenhash_active ON "PosTerminalDevice" ("tokenHash")
WHERE
  "tokenHash" IS NOT NULL
  AND "deletedAt" IS NULL;


CREATE INDEX IF NOT EXISTS idx_posdevice_branch_active ON "PosTerminalDevice" ("brandId", "branchId", "status")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "DeviceProvisioningRequest" (
  "id" UUID PRIMARY KEY DEFAULT uuid_generate_v4 (),
  "brandId" UUID NOT NULL,
  "branchId" UUID NOT NULL,
  "requestedByStaffId" UUID NOT NULL,
  "quantity" INT NOT NULL DEFAULT 1,
  "terminalMode" VARCHAR(16) NOT NULL DEFAULT 'POS',
  "hardwareNotes" TEXT,
  "shippingAddress" TEXT NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'REQUESTED',
  "fulfilledByPlatformUserId" UUID,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


ALTER TABLE "DeviceProvisioningRequest"
DROP CONSTRAINT IF EXISTS fk_devreq_brand;


ALTER TABLE "DeviceProvisioningRequest"
ADD CONSTRAINT fk_devreq_brand FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "DeviceProvisioningRequest" VALIDATE CONSTRAINT fk_devreq_brand;


ALTER TABLE "DeviceProvisioningRequest"
DROP CONSTRAINT IF EXISTS fk_devreq_branch;


ALTER TABLE "DeviceProvisioningRequest"
ADD CONSTRAINT fk_devreq_branch FOREIGN KEY ("branchId") REFERENCES "BrandBranch" ("id") ON DELETE CASCADE NOT VALID;


ALTER TABLE "DeviceProvisioningRequest" VALIDATE CONSTRAINT fk_devreq_branch;


ALTER TABLE "DeviceProvisioningRequest"
DROP CONSTRAINT IF EXISTS fk_devreq_staff;


ALTER TABLE "DeviceProvisioningRequest"
ADD CONSTRAINT fk_devreq_staff FOREIGN KEY ("requestedByStaffId") REFERENCES "BrandStaff" ("id") ON DELETE RESTRICT NOT VALID;


ALTER TABLE "DeviceProvisioningRequest" VALIDATE CONSTRAINT fk_devreq_staff;


ALTER TABLE "DeviceProvisioningRequest"
DROP CONSTRAINT IF EXISTS fk_devreq_platformuser;


ALTER TABLE "DeviceProvisioningRequest"
ADD CONSTRAINT fk_devreq_platformuser FOREIGN KEY ("fulfilledByPlatformUserId") REFERENCES "User" ("id") ON DELETE SET NULL NOT VALID;


ALTER TABLE "DeviceProvisioningRequest" VALIDATE CONSTRAINT fk_devreq_platformuser;


CREATE INDEX IF NOT EXISTS idx_devreq_brand_status ON "DeviceProvisioningRequest" ("brandId", "status")
WHERE
  "deletedAt" IS NULL;
