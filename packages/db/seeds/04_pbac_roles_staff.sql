-- 5. SEED PREDEFINED SYSTEM ROLES & PERMISSIONS PER BRAND
INSERT INTO
  "StaffRole" (
    "brandId",
    "name",
    "description",
    "isSystemRole",
    "createdBy",
    "updatedBy"
  )
SELECT
  r."id",
  role_def.role_name,
  role_def.role_desc,
  TRUE,
  pg_temp.seed_actor ()::UUID,
  pg_temp.seed_actor ()::UUID
FROM
  "Brand" r
  CROSS JOIN (
    VALUES
      (
        'BRAND_OWNER',
        'Multi-branch brand owner with unrestricted brand & branch governance'
      ),
      (
        'BRAND_ADMIN',
        'Delegated brand executive with full operational & multi-branch control (managed/suspended only by Owner)'
      ),
      (
        'OPERATIONAL_MANAGER',
        'Regional/multi-branch operational manager across assigned branches'
      ),
      (
        'BRANCH_MANAGER',
        'Branch manager handling daily floor operations, pricing proposals, and staff'
      ),
      (
        'SHIFT_SUPERVISOR',
        'Shift lead with order settlement, floor discounts, and status toggle rights'
      ),
      (
        'CASHIER',
        'Front-of-house cashier for order taking and bill settlement'
      ),
      (
        'KITCHEN_STAFF',
        'Kitchen display and order fulfillment staff'
      ),
      (
        'STAFF',
        'Lightweight helper role for home kitchens and small single-site teams'
      )
  ) AS role_def (role_name, role_desc)
ON CONFLICT DO NOTHING;


INSERT INTO
  "StaffRolePermission" (
    "staffRoleId",
    "permission",
    "createdBy",
    "updatedBy"
  )
SELECT
  sr."id",
  perm_def.permission,
  pg_temp.seed_actor ()::UUID,
  pg_temp.seed_actor ()::UUID
FROM
  "StaffRole" sr
  JOIN "Brand" b ON b."id" = sr."brandId"
  JOIN (
    VALUES
      ('BRAND_OWNER', 'brand:ownership:hold'),
      ('BRAND_OWNER', 'brand:branch:read'),
      ('BRAND_OWNER', 'brand:branch:update'),
      ('BRAND_OWNER', 'brand:branch:relocate'),
      (
        'BRAND_OWNER',
        'brand:branch:deactivate'
      ),
      ('BRAND_OWNER', 'brand:branch:create'),
      (
        'BRAND_OWNER',
        'brand:pickup-whitelist:read'
      ),
      (
        'BRAND_OWNER',
        'brand:pickup-whitelist:review'
      ),
      (
        'BRAND_OWNER',
        'brand:support:authorize'
      ),
      ('BRAND_OWNER', 'catalog:item:read'),
      ('BRAND_OWNER', 'catalog:item:create'),
      ('BRAND_OWNER', 'catalog:item:update'),
      ('BRAND_OWNER', 'catalog:item:delete'),
      ('BRAND_OWNER', 'catalog:price:update'),
      ('BRAND_OWNER', 'catalog:price:review'),
      ('BRAND_OWNER', 'catalog:policy:read'),
      ('BRAND_OWNER', 'catalog:policy:update'),
      ('BRAND_OWNER', 'orders:order:read'),
      ('BRAND_OWNER', 'orders:order:place'),
      ('BRAND_OWNER', 'orders:dine-in:place'),
      (
        'BRAND_OWNER',
        'orders:order:transition'
      ),
      ('BRAND_OWNER', 'orders:order:cancel'),
      ('BRAND_OWNER', 'orders:order:settle'),
      ('BRAND_OWNER', 'orders:discount:apply'),
      ('BRAND_OWNER', 'orders:comp:waive'),
      ('BRAND_OWNER', 'orders:refund:create'),
      ('BRAND_OWNER', 'ledger:entry:read'),
      ('BRAND_OWNER', 'ledger:saved-card:read'),
      (
        'BRAND_OWNER',
        'ledger:saved-card:manage'
      ),
      ('BRAND_OWNER', 'staff:member:read'),
      ('BRAND_OWNER', 'staff:member:create'),
      ('BRAND_OWNER', 'staff:member:update'),
      ('BRAND_OWNER', 'staff:member:suspend'),
      ('BRAND_OWNER', 'staff:member:reinstate'),
      ('BRAND_OWNER', 'staff:member:offboard'),
      ('BRAND_OWNER', 'staff:pin:update'),
      ('BRAND_OWNER', 'staff:role:read'),
      ('BRAND_OWNER', 'staff:role:create'),
      ('BRAND_OWNER', 'staff:role:update'),
      ('BRAND_OWNER', 'staff:role:delete'),
      ('BRAND_OWNER', 'pos:terminal:read'),
      ('BRAND_OWNER', 'pos:terminal:pair'),
      ('BRAND_OWNER', 'pos:terminal:unpair'),
      (
        'BRAND_OWNER',
        'pos:terminal:force-unpair'
      ),
      ('BRAND_OWNER', 'pos:terminal:revoke'),
      ('BRAND_OWNER', 'pos:recovery:import'),
      (
        'BRAND_OWNER',
        'pos:recovery:rotate-key'
      ),
      ('BRAND_ADMIN', 'brand:branch:read'),
      ('BRAND_ADMIN', 'brand:branch:update'),
      ('BRAND_ADMIN', 'brand:branch:relocate'),
      (
        'BRAND_ADMIN',
        'brand:branch:deactivate'
      ),
      ('BRAND_ADMIN', 'brand:branch:create'),
      (
        'BRAND_ADMIN',
        'brand:pickup-whitelist:read'
      ),
      (
        'BRAND_ADMIN',
        'brand:pickup-whitelist:review'
      ),
      (
        'BRAND_ADMIN',
        'brand:support:authorize'
      ),
      ('BRAND_ADMIN', 'catalog:item:read'),
      ('BRAND_ADMIN', 'catalog:item:create'),
      ('BRAND_ADMIN', 'catalog:item:update'),
      ('BRAND_ADMIN', 'catalog:item:delete'),
      ('BRAND_ADMIN', 'catalog:price:update'),
      ('BRAND_ADMIN', 'catalog:price:review'),
      ('BRAND_ADMIN', 'catalog:policy:read'),
      ('BRAND_ADMIN', 'catalog:policy:update'),
      ('BRAND_ADMIN', 'orders:order:read'),
      ('BRAND_ADMIN', 'orders:order:place'),
      ('BRAND_ADMIN', 'orders:dine-in:place'),
      (
        'BRAND_ADMIN',
        'orders:order:transition'
      ),
      ('BRAND_ADMIN', 'orders:order:cancel'),
      ('BRAND_ADMIN', 'orders:order:settle'),
      ('BRAND_ADMIN', 'orders:discount:apply'),
      ('BRAND_ADMIN', 'orders:comp:waive'),
      ('BRAND_ADMIN', 'orders:refund:create'),
      ('BRAND_ADMIN', 'ledger:entry:read'),
      ('BRAND_ADMIN', 'ledger:saved-card:read'),
      (
        'BRAND_ADMIN',
        'ledger:saved-card:manage'
      ),
      ('BRAND_ADMIN', 'staff:member:read'),
      ('BRAND_ADMIN', 'staff:member:create'),
      ('BRAND_ADMIN', 'staff:member:update'),
      ('BRAND_ADMIN', 'staff:member:suspend'),
      ('BRAND_ADMIN', 'staff:member:reinstate'),
      ('BRAND_ADMIN', 'staff:member:offboard'),
      ('BRAND_ADMIN', 'staff:pin:update'),
      ('BRAND_ADMIN', 'staff:role:read'),
      ('BRAND_ADMIN', 'staff:role:create'),
      ('BRAND_ADMIN', 'staff:role:update'),
      ('BRAND_ADMIN', 'staff:role:delete'),
      ('BRAND_ADMIN', 'pos:terminal:read'),
      ('BRAND_ADMIN', 'pos:terminal:pair'),
      ('BRAND_ADMIN', 'pos:terminal:unpair'),
      (
        'BRAND_ADMIN',
        'pos:terminal:force-unpair'
      ),
      ('BRAND_ADMIN', 'pos:terminal:revoke'),
      ('BRAND_ADMIN', 'pos:recovery:import'),
      (
        'BRAND_ADMIN',
        'pos:recovery:rotate-key'
      ),
      (
        'OPERATIONAL_MANAGER',
        'brand:branch:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'brand:branch:update'
      ),
      (
        'OPERATIONAL_MANAGER',
        'brand:branch:relocate'
      ),
      (
        'OPERATIONAL_MANAGER',
        'brand:branch:create'
      ),
      (
        'OPERATIONAL_MANAGER',
        'brand:support:authorize'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:item:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:item:create'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:item:update'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:item:delete'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:price:update'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:price:review'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:policy:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:order:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:order:place'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:dine-in:place'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:order:transition'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:order:cancel'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:order:settle'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:discount:apply'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:comp:waive'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:refund:create'
      ),
      (
        'OPERATIONAL_MANAGER',
        'ledger:entry:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'staff:member:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'staff:member:create'
      ),
      (
        'OPERATIONAL_MANAGER',
        'staff:member:update'
      ),
      (
        'OPERATIONAL_MANAGER',
        'staff:pin:update'
      ),
      (
        'OPERATIONAL_MANAGER',
        'staff:role:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'pos:terminal:read'
      ),
      (
        'OPERATIONAL_MANAGER',
        'pos:terminal:pair'
      ),
      (
        'OPERATIONAL_MANAGER',
        'pos:terminal:unpair'
      ),
      ('BRANCH_MANAGER', 'brand:branch:read'),
      ('BRANCH_MANAGER', 'brand:branch:update'),
      ('BRANCH_MANAGER', 'catalog:item:read'),
      ('BRANCH_MANAGER', 'catalog:item:create'),
      ('BRANCH_MANAGER', 'catalog:item:update'),
      ('BRANCH_MANAGER', 'catalog:item:delete'),
      (
        'BRANCH_MANAGER',
        'catalog:price:update'
      ),
      ('BRANCH_MANAGER', 'orders:order:read'),
      ('BRANCH_MANAGER', 'orders:order:place'),
      (
        'BRANCH_MANAGER',
        'orders:dine-in:place'
      ),
      (
        'BRANCH_MANAGER',
        'orders:order:transition'
      ),
      ('BRANCH_MANAGER', 'orders:order:cancel'),
      ('BRANCH_MANAGER', 'orders:order:settle'),
      (
        'BRANCH_MANAGER',
        'orders:discount:apply'
      ),
      ('BRANCH_MANAGER', 'orders:comp:waive'),
      (
        'BRANCH_MANAGER',
        'orders:refund:create'
      ),
      ('BRANCH_MANAGER', 'staff:member:read'),
      ('BRANCH_MANAGER', 'staff:member:create'),
      ('BRANCH_MANAGER', 'staff:member:update'),
      ('BRANCH_MANAGER', 'staff:pin:update'),
      ('BRANCH_MANAGER', 'staff:role:read'),
      ('BRANCH_MANAGER', 'pos:terminal:read'),
      ('BRANCH_MANAGER', 'pos:terminal:pair'),
      ('SHIFT_SUPERVISOR', 'brand:branch:read'),
      (
        'SHIFT_SUPERVISOR',
        'brand:branch:update'
      ),
      ('SHIFT_SUPERVISOR', 'orders:order:read'),
      (
        'SHIFT_SUPERVISOR',
        'orders:order:place'
      ),
      (
        'SHIFT_SUPERVISOR',
        'orders:dine-in:place'
      ),
      (
        'SHIFT_SUPERVISOR',
        'orders:order:transition'
      ),
      (
        'SHIFT_SUPERVISOR',
        'orders:order:cancel'
      ),
      (
        'SHIFT_SUPERVISOR',
        'orders:order:settle'
      ),
      (
        'SHIFT_SUPERVISOR',
        'orders:discount:apply'
      ),
      ('CASHIER', 'orders:order:read'),
      ('CASHIER', 'orders:order:place'),
      ('CASHIER', 'orders:dine-in:place'),
      ('CASHIER', 'orders:order:settle'),
      ('KITCHEN_STAFF', 'orders:order:read'),
      (
        'KITCHEN_STAFF',
        'orders:order:transition'
      ),
      ('STAFF', 'brand:branch:read'),
      ('STAFF', 'brand:branch:update'),
      ('STAFF', 'orders:order:read'),
      ('STAFF', 'orders:order:place'),
      ('STAFF', 'orders:order:transition'),
      ('STAFF', 'orders:order:settle')
  ) AS perm_def (role_name, permission) ON sr."name" = perm_def.role_name
WHERE
  (
    perm_def.permission <> 'brand:branch:create'
    OR b."brandType" = 'MULTI_BRANCH'
  )
  AND (
    perm_def.permission NOT LIKE 'brand:pickup-whitelist:%'
    OR b."brandType" = 'HOME_KITCHEN'
  )
  AND (
    perm_def.permission <> 'orders:dine-in:place'
    OR b."brandType" IN ('SINGLE_BRANCH', 'MULTI_BRANCH')
  )
  AND (
    perm_def.permission <> 'orders:discount:apply'
    OR b."enableCustomerDiscounts" = TRUE
  )
  AND (
    (
      perm_def.permission NOT LIKE 'staff:%'
      AND perm_def.permission NOT LIKE 'pos:%'
    )
    OR b."brandType" IN (
      'CLOUD_KITCHEN',
      'SINGLE_BRANCH',
      'MULTI_BRANCH'
    )
  )
ON CONFLICT DO NOTHING;


INSERT INTO
  "BrandStaff" (
    "id",
    "brandId",
    "email",
    "username",
    "passwordHash",
    "fullName",
    "preferredName",
    "primaryPhone",
    "whatsappNumber",
    "primaryAddress",
    "designation",
    "idProofName1",
    "idProofValue1",
    "roleId",
    "createdBy",
    "updatedBy"
  )
SELECT
  staff_def.staff_id::UUID,
  r."id",
  staff_def.email,
  staff_def.username,
  '$2b$10$MockHashedPasswordStringForTenantStaff',
  staff_def.staff_name,
  staff_def.preferred_name,
  staff_def.primary_phone,
  staff_def.whatsapp_number,
  staff_def.primary_address,
  staff_def.designation,
  staff_def.id_proof_name_1,
  staff_def.id_proof_value_1,
  sr."id",
  pg_temp.seed_actor (),
  pg_temp.seed_actor ()
FROM
  (
    VALUES
      (
        'c0000000-0000-4000-8000-000000000001',
        'zaras-kitchen',
        'zara@zaras-kitchen.com',
        'zara',
        'Zara Khan',
        'Zara',
        '+923001110001',
        '+923001110001',
        'Block 4, Gulshan-e-Iqbal, Karachi',
        'Owner',
        'CNIC',
        '42101-1234567-2',
        'BRAND_OWNER'
      ),
      (
        'c0000000-0000-4000-8000-000000000002',
        'bitein',
        'john@bitein.com',
        'john',
        'John Miller',
        'John',
        '+447700900102',
        '+447700900102',
        '14 Oxford Street, London',
        'Owner',
        'UK NI Number',
        'QQ 12 34 56 A',
        'BRAND_OWNER'
      ),
      (
        'c0000000-0000-4000-8000-000000000003',
        'burgerlab-cloud',
        'leo@burgerlab-cloud.com',
        'leo',
        'Leo Carter',
        'Leo',
        '+447700900103',
        '+447700900103',
        '22 Deansgate, Manchester',
        'Owner',
        'UK NI Number',
        'QQ 22 33 44 B',
        'BRAND_OWNER'
      ),
      (
        'c0000000-0000-4000-8000-000000000004',
        'pizzain',
        'sam@pizzain.com',
        'sam',
        'Samuel Brooks',
        'Sam',
        '+447700900104',
        '+447700900104',
        '8 King Street, Birmingham',
        'Owner',
        'UK NI Number',
        'QQ 33 44 55 C',
        'BRAND_OWNER'
      ),
      (
        'c0000000-0000-4000-8000-000000000005',
        'pizzain',
        'mia@pizzain.com',
        'mia',
        'Mia Patel',
        'Mia',
        '+447700900105',
        '+447700900105',
        '19 Soho Square, London',
        'Branch Manager',
        'Passport',
        'P88492011',
        'BRANCH_MANAGER'
      ),
      (
        'c0000000-0000-4000-8000-000000000006',
        'pizzain',
        'ella@pizzain.com',
        'ella',
        'Ella Hughes',
        'Ella',
        '+447700900106',
        NULL,
        '41 Camden High St, London',
        'Cashier',
        NULL,
        NULL,
        'CASHIER'
      ),
      (
        'c0000000-0000-4000-8000-000000000007',
        'pizza-hut',
        'tom@pizza-hut.com',
        'tom',
        'Thomas Reed',
        'Tom',
        '+447700900107',
        '+447700900107',
        '101 Piccadilly, London',
        'Owner',
        'UK NI Number',
        'QQ 77 88 99 D',
        'BRAND_OWNER'
      ),
      (
        'c0000000-0000-4000-8000-000000000008',
        'pizza-hut',
        'max@pizza-hut.com',
        'max',
        'Maximilian Shaw',
        'Max',
        '+447700900108',
        '+447700900108',
        '55 Baker Street, London',
        'Operational Manager',
        'Driving Licence',
        'SHAW90123456',
        'OPERATIONAL_MANAGER'
      ),
      (
        'c0000000-0000-4000-8000-000000000009',
        'pizza-hut',
        'ben@pizza-hut.com',
        'ben',
        'Benjamin Cole',
        'Ben',
        '+447700900109',
        '+447700900109',
        '12 Victoria Road, Leeds',
        'Branch Manager',
        'UK NI Number',
        'QQ 55 66 77 E',
        'BRANCH_MANAGER'
      ),
      (
        'c0000000-0000-4000-8000-000000000010',
        'pizza-hut',
        'amy@pizza-hut.com',
        'amy',
        'Amelia Foster',
        'Amy',
        '+447700900110',
        NULL,
        '7 Park Lane, London',
        'Cashier',
        NULL,
        NULL,
        'CASHIER'
      ),
      (
        'c0000000-0000-4000-8000-000000000011',
        'kfc',
        'rex@kfc.com',
        'rex',
        'Rex Turner',
        'Rex',
        '+447700900601',
        '+447700900601',
        '10 Drury Lane, London',
        'Owner',
        'UK NI Number',
        'QQ 61 62 63 A',
        'BRAND_OWNER'
      ),
      (
        'c0000000-0000-4000-8000-000000000012',
        'kfc',
        'jay@kfc.com',
        'jay',
        'Jay Bennett',
        'Jay',
        '+447700900602',
        '+447700900602',
        '24 Neal Street, London',
        'Branch Manager',
        'UK NI Number',
        'QQ 64 65 66 B',
        'BRANCH_MANAGER'
      ),
      (
        'c0000000-0000-4000-8000-000000000013',
        'kfc',
        'taz@kfc.com',
        'taz',
        'Taz Morgan',
        'Taz',
        '+447700900603',
        NULL,
        '88 Charing Cross Rd, London',
        'Cashier',
        'UK NI Number',
        'QQ 67 68 69 C',
        'CASHIER'
      )
  ) AS staff_def (
    staff_id,
    brand_handle,
    email,
    username,
    staff_name,
    preferred_name,
    primary_phone,
    whatsapp_number,
    primary_address,
    designation,
    id_proof_name_1,
    id_proof_value_1,
    pbac_role
  )
  JOIN "Brand" r ON r."handle" = staff_def.brand_handle
  JOIN "StaffRole" sr ON sr."brandId" = r."id"
  AND sr."name" = staff_def.pbac_role
ON CONFLICT ("email") DO NOTHING;


INSERT INTO
  "StaffBranchAssignment" (
    "staffId",
    "branchId",
    "staffRoleId",
    "isPrimary",
    "createdBy",
    "updatedBy"
  )
SELECT
  assign_def.staff_id::UUID,
  assign_def.branch_id::UUID,
  rs."roleId",
  assign_def.is_primary,
  pg_temp.seed_actor (),
  pg_temp.seed_actor ()
FROM
  (
    VALUES
      (
        'c0000000-0000-4000-8000-000000000001',
        'b0000000-0000-4000-8000-000000000001',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000002',
        'b0000000-0000-4000-8000-000000000002',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000003',
        'b0000000-0000-4000-8000-000000000003',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000004',
        'b0000000-0000-4000-8000-000000000004',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000004',
        'b0000000-0000-4000-8000-000000000005',
        FALSE
      ),
      (
        'c0000000-0000-4000-8000-000000000005',
        'b0000000-0000-4000-8000-000000000004',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000006',
        'b0000000-0000-4000-8000-000000000005',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000007',
        'b0000000-0000-4000-8000-000000000006',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000007',
        'b0000000-0000-4000-8000-000000000007',
        FALSE
      ),
      (
        'c0000000-0000-4000-8000-000000000007',
        'b0000000-0000-4000-8000-000000000008',
        FALSE
      ),
      (
        'c0000000-0000-4000-8000-000000000008',
        'b0000000-0000-4000-8000-000000000006',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000008',
        'b0000000-0000-4000-8000-000000000007',
        FALSE
      ),
      (
        'c0000000-0000-4000-8000-000000000009',
        'b0000000-0000-4000-8000-000000000007',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000010',
        'b0000000-0000-4000-8000-000000000006',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000011',
        'b0000000-0000-4000-8000-000000000009',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000012',
        'b0000000-0000-4000-8000-000000000009',
        TRUE
      ),
      (
        'c0000000-0000-4000-8000-000000000013',
        'b0000000-0000-4000-8000-000000000009',
        TRUE
      )
  ) AS assign_def (staff_id, branch_id, is_primary)
  JOIN "BrandStaff" rs ON rs."id" = assign_def.staff_id::UUID
ON CONFLICT DO NOTHING;
