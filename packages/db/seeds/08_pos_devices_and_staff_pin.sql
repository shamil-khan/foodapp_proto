INSERT INTO
  "StaffRolePermission" (
    "staffRoleId",
    "permission",
    "createdBy",
    "updatedBy"
  )
SELECT
  sr."id",
  'pos:devices:pair',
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


WITH
  ranked_staff AS (
    SELECT
      "id",
      (
        100 + row_number() OVER (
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
