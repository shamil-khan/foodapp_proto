INSERT INTO
  "StaffRolePermission" (
    "staffRoleId",
    "permission",
    "createdBy",
    "updatedBy"
  )
SELECT
  sr."id",
  'pos:terminal:pair',
  pg_temp.seed_actor ()::UUID,
  pg_temp.seed_actor ()::UUID
FROM
  "StaffRole" sr
WHERE
  sr."name" IN (
    'OWNER',
    'BRAND_OWNER',
    'OPERATIONAL_MANAGER',
    'BRANCH_MANAGER'
  )
  AND sr."deletedAt" IS NULL
ON CONFLICT DO NOTHING;


INSERT INTO
  "PermissionRiskLevel" (
    "code",
    "label",
    "description",
    "requiresConsent",
    "requiresAuditReason",
    "sortOrder",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    'STANDARD',
    'Standard Operations',
    'Standard daily floor, order-taking, and read-only operational actions',
    FALSE,
    FALSE,
    10,
    pg_temp.seed_actor ()::UUID,
    pg_temp.seed_actor ()::UUID
  ),
  (
    'OPERATIONAL',
    'Operational Controls',
    'Operational controls bounded by brand pricing, status, or floor caps',
    FALSE,
    FALSE,
    20,
    pg_temp.seed_actor ()::UUID,
    pg_temp.seed_actor ()::UUID
  ),
  (
    'FINANCIAL',
    'Financial & Revenue Impact',
    'Actions affecting cash settlement, refunds, comp waive-offs, or menu prices',
    TRUE,
    TRUE,
    30,
    pg_temp.seed_actor ()::UUID,
    pg_temp.seed_actor ()::UUID
  ),
  (
    'ADMINISTRATIVE',
    'Administrative & Security',
    'Privileged delegation of staff permissions, roles, policies, terminals, or JIT support',
    TRUE,
    TRUE,
    40,
    pg_temp.seed_actor ()::UUID,
    pg_temp.seed_actor ()::UUID
  )
ON CONFLICT ("code") DO UPDATE
SET
  "label" = EXCLUDED."label",
  "description" = EXCLUDED."description",
  "requiresConsent" = EXCLUDED."requiresConsent",
  "requiresAuditReason" = EXCLUDED."requiresAuditReason",
  "sortOrder" = EXCLUDED."sortOrder",
  "updatedAt" = CURRENT_TIMESTAMP,
  "updatedBy" = pg_temp.seed_actor ()::UUID;


WITH
  ranked_staff AS (
    SELECT
      "id",
      (
        coalesce(
          (
            SELECT
              max(existing."staffCode"::INT)
            FROM
              "BrandStaff" existing
            WHERE
              existing."brandId" = "BrandStaff"."brandId"
              AND existing."staffCode" ~ '^[0-9]+$'
          ),
          100
        ) + row_number() OVER (
          PARTITION BY
            "brandId"
          ORDER BY
            "createdAt" ASC,
            "id" ASC
        )
      )::TEXT AS "nextCode"
    FROM
      "BrandStaff"
    WHERE
      "deletedAt" IS NULL
      AND "staffCode" IS NULL
  )
UPDATE "BrandStaff" bs
SET
  "staffCode" = rs."nextCode",
  "pinHash" = coalesce(
    bs."pinHash",
    'scrypt$fappseedpin00001$645e45e662b3058927c3405c4477867527c934e7c617f2818b2d569d1b963d51853e7b11c0f889e3e8a71b785f0b84cf90c2f74651a89f0c207a8e07645e31c9'
  )
FROM
  ranked_staff rs
WHERE
  bs."id" = rs."id";


INSERT INTO
  "PosTerminalDevice" (
    "brandId",
    "branchId",
    "deviceCode",
    "stationNumber",
    "label",
    "terminalMode",
    "hardwareId",
    "hardwarePlatform",
    "deviceModel",
    "status",
    "createdBy",
    "updatedBy"
  )
SELECT
  b."brandId",
  b."id",
  'POS-' || upper(
    right(replace(b."id"::TEXT, '-', ''), 8)
  ),
  '0001',
  b."name" || ' Till 1',
  'POS',
  'seed-hw-' || b."id"::TEXT,
  'WEB',
  'Seeded POS Terminal',
  'ACTIVE',
  pg_temp.seed_actor ()::UUID,
  pg_temp.seed_actor ()::UUID
FROM
  "BrandBranch" b
WHERE
  b."deletedAt" IS NULL
  AND NOT EXISTS (
    SELECT
      1
    FROM
      "PosTerminalDevice" d
    WHERE
      d."branchId" = b."id"
      AND d."deletedAt" IS NULL
  );


UPDATE "BrandStaff"
SET
  "pinHash" = 'scrypt$fappseedpin00001$dfc7e50e28a1bd159b440b7e91d222a793ca59314e4d6c0c1af3cb36cd45cd33b2e4c0ba348b4a137db9ac0f5c3db2f26730948f73078fd7f99a955af7c7537f',
  "updatedAt" = CURRENT_TIMESTAMP,
  "updatedBy" = pg_temp.seed_actor ()::UUID
WHERE
  "id" IN (
    'c0000000-0000-4000-8000-000000000011'::UUID,
    'c0000000-0000-4000-8000-000000000012'::UUID,
    'c0000000-0000-4000-8000-000000000013'::UUID
  );
