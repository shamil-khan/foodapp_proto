ALTER TABLE "PosTerminalDevice"
ADD COLUMN IF NOT EXISTS "stationNumber" VARCHAR(4),
ADD COLUMN IF NOT EXISTS "hardwareId" VARCHAR(128),
ADD COLUMN IF NOT EXISTS "hardwarePlatform" VARCHAR(32) NOT NULL DEFAULT 'WEB',
ADD COLUMN IF NOT EXISTS "deviceModel" VARCHAR(120),
ADD COLUMN IF NOT EXISTS "pairedIpAddress" VARCHAR(45),
ADD COLUMN IF NOT EXISTS "assetTag" VARCHAR(64);


WITH
  ranked_devices AS (
    SELECT
      "id",
      lpad(
        (
          row_number() OVER (
            PARTITION BY
              "branchId"
            ORDER BY
              "createdAt" ASC,
              "id" ASC
          )
        )::TEXT,
        4,
        '0'
      ) AS "nextStation"
    FROM
      "PosTerminalDevice"
  )
UPDATE "PosTerminalDevice" d
SET
  "stationNumber" = coalesce(d."stationNumber", rd."nextStation"),
  "hardwareId" = coalesce(
    d."hardwareId",
    'legacy-' || d."id"::TEXT
  )
FROM
  ranked_devices rd
WHERE
  d."id" = rd."id";


ALTER TABLE "PosTerminalDevice"
ALTER COLUMN "stationNumber"
SET NOT NULL,
ALTER COLUMN "hardwareId"
SET NOT NULL;


CREATE UNIQUE INDEX IF NOT EXISTS uq_posdevice_branch_station_number_active ON "PosTerminalDevice" ("branchId", "stationNumber")
WHERE
  "deletedAt" IS NULL
  AND "status" = 'ACTIVE';


CREATE UNIQUE INDEX IF NOT EXISTS uq_posdevice_branch_label_active ON "PosTerminalDevice" ("branchId", lower("label"))
WHERE
  "deletedAt" IS NULL
  AND "status" = 'ACTIVE';


CREATE INDEX IF NOT EXISTS idx_posdevice_brand_hardware ON "PosTerminalDevice" ("brandId", "hardwareId")
WHERE
  "deletedAt" IS NULL;


CREATE TABLE IF NOT EXISTS "PermissionRiskLevel" (
  "code" TEXT PRIMARY KEY,
  "label" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "requiresConsent" BOOLEAN NOT NULL DEFAULT FALSE,
  "requiresAuditReason" BOOLEAN NOT NULL DEFAULT FALSE,
  "sortOrder" INT NOT NULL DEFAULT 10,
  "rowVersion" INT NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" UUID NOT NULL,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedBy" UUID NOT NULL,
  "deletedAt" TIMESTAMP,
  "deletedBy" UUID
);


CREATE INDEX IF NOT EXISTS idx_permission_risk_level_active ON "PermissionRiskLevel" ("sortOrder" ASC)
WHERE
  "deletedAt" IS NULL;


-- Staff profile details, primary/secondary contacts, WhatsApp, avatar, and up to 5 regional ID proofs (NI, CNIC, Passport, etc.)
ALTER TABLE "BrandStaff"
RENAME COLUMN "name" TO "fullName";


ALTER TABLE "BrandStaff"
RENAME COLUMN "phoneNumber" TO "primaryPhone";


ALTER TABLE "BrandStaff"
ADD COLUMN IF NOT EXISTS "preferredName" TEXT,
ADD COLUMN IF NOT EXISTS "secondaryPhone" TEXT,
ADD COLUMN IF NOT EXISTS "whatsappNumber" TEXT,
ADD COLUMN IF NOT EXISTS "primaryAddress" TEXT,
ADD COLUMN IF NOT EXISTS "secondaryAddress" TEXT,
ADD COLUMN IF NOT EXISTS "designation" TEXT,
ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT,
ADD COLUMN IF NOT EXISTS "idProofName1" TEXT,
ADD COLUMN IF NOT EXISTS "idProofValue1" TEXT,
ADD COLUMN IF NOT EXISTS "idProofName2" TEXT,
ADD COLUMN IF NOT EXISTS "idProofValue2" TEXT,
ADD COLUMN IF NOT EXISTS "idProofName3" TEXT,
ADD COLUMN IF NOT EXISTS "idProofValue3" TEXT,
ADD COLUMN IF NOT EXISTS "idProofName4" TEXT,
ADD COLUMN IF NOT EXISTS "idProofValue4" TEXT,
ADD COLUMN IF NOT EXISTS "idProofName5" TEXT,
ADD COLUMN IF NOT EXISTS "idProofValue5" TEXT;


-- Staff suspension columns (separate from permanent soft-delete deletedAt) and permanent username reservation
ALTER TABLE "BrandStaff"
ADD COLUMN IF NOT EXISTS "suspendedAt" TIMESTAMP,
ADD COLUMN IF NOT EXISTS "suspendedBy" UUID,
ADD COLUMN IF NOT EXISTS "suspensionReason" TEXT;


CREATE INDEX IF NOT EXISTS idx_brandstaff_suspended ON "BrandStaff" ("brandId", "suspendedAt")
WHERE
  "deletedAt" IS NULL;


DROP INDEX IF EXISTS uq_staff_brand_username_active;


CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_brand_username ON "BrandStaff" ("brandId", "username")
WHERE
  "username" IS NOT NULL;


-- Rename PermissionRiskLevel codes to STANDARD, OPERATIONAL, FINANCIAL, ADMINISTRATIVE
UPDATE "PermissionRiskLevel"
SET
  "code" = 'STANDARD',
  "label" = 'Standard Operations',
  "description" = 'Standard daily floor, order-taking, and read-only operational actions',
  "rowVersion" = "rowVersion" + 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE
  "code" = 'ROUTINE'
  AND NOT EXISTS (
    SELECT
      1
    FROM
      "PermissionRiskLevel"
    WHERE
      "code" = 'STANDARD'
  );


UPDATE "PermissionRiskLevel"
SET
  "code" = 'OPERATIONAL',
  "label" = 'Operational Controls',
  "description" = 'Operational controls bounded by brand pricing, status, or floor caps',
  "rowVersion" = "rowVersion" + 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE
  "code" = 'GUARDRAILED'
  AND NOT EXISTS (
    SELECT
      1
    FROM
      "PermissionRiskLevel"
    WHERE
      "code" = 'OPERATIONAL'
  );


UPDATE "PermissionRiskLevel"
SET
  "code" = 'ADMINISTRATIVE',
  "label" = 'Administrative & Security',
  "description" = 'Privileged delegation of staff permissions, roles, policies, terminals, or JIT support',
  "rowVersion" = "rowVersion" + 1,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE
  "code" = 'GOVERNANCE'
  AND NOT EXISTS (
    SELECT
      1
    FROM
      "PermissionRiskLevel"
    WHERE
      "code" = 'ADMINISTRATIVE'
  );
