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
  JOIN (
    VALUES
      ('BRAND_OWNER', 'brand:ownership'),
      ('BRAND_OWNER', 'brand:branches:create'),
      ('BRAND_ADMIN', 'brand:branches:create'),
      (
        'BRAND_ADMIN',
        'brand:support:authorize'
      ),
      ('BRAND_ADMIN', 'branch:settings:manage'),
      ('BRAND_ADMIN', 'branch:status:manage'),
      (
        'BRAND_ADMIN',
        'branch:whitelist:manage'
      ),
      ('BRAND_ADMIN', 'catalog:menu:manage'),
      ('BRAND_ADMIN', 'catalog:price:update'),
      ('BRAND_ADMIN', 'catalog:price:approve'),
      ('BRAND_ADMIN', 'pricing:policy:manage'),
      ('BRAND_ADMIN', 'orders:read'),
      ('BRAND_ADMIN', 'orders:place'),
      ('BRAND_ADMIN', 'orders:settle'),
      ('BRAND_ADMIN', 'orders:discount:apply'),
      ('BRAND_ADMIN', 'orders:comp:waive'),
      ('BRAND_ADMIN', 'orders:refund'),
      ('BRAND_ADMIN', 'ledger:read'),
      ('BRAND_ADMIN', 'staff:roles:manage'),
      ('BRAND_ADMIN', 'staff:manage'),
      ('BRAND_ADMIN', 'pos:devices:pair'),
      (
        'BRAND_OWNER',
        'brand:support:authorize'
      ),
      ('BRAND_OWNER', 'branch:settings:manage'),
      ('BRAND_OWNER', 'branch:status:manage'),
      (
        'BRAND_OWNER',
        'branch:whitelist:manage'
      ),
      ('BRAND_OWNER', 'catalog:menu:manage'),
      ('BRAND_OWNER', 'catalog:price:update'),
      ('BRAND_OWNER', 'catalog:price:approve'),
      ('BRAND_OWNER', 'pricing:policy:manage'),
      ('BRAND_OWNER', 'orders:read'),
      ('BRAND_OWNER', 'orders:place'),
      ('BRAND_OWNER', 'orders:settle'),
      ('BRAND_OWNER', 'orders:discount:apply'),
      ('BRAND_OWNER', 'orders:comp:waive'),
      ('BRAND_OWNER', 'orders:refund'),
      ('BRAND_OWNER', 'ledger:read'),
      ('BRAND_OWNER', 'staff:roles:manage'),
      ('BRAND_OWNER', 'staff:manage'),
      ('BRAND_OWNER', 'pos:devices:pair'),
      (
        'OPERATIONAL_MANAGER',
        'brand:branches:create'
      ),
      (
        'OPERATIONAL_MANAGER',
        'brand:support:authorize'
      ),
      (
        'OPERATIONAL_MANAGER',
        'branch:settings:manage'
      ),
      (
        'OPERATIONAL_MANAGER',
        'branch:status:manage'
      ),
      (
        'OPERATIONAL_MANAGER',
        'branch:whitelist:manage'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:menu:manage'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:price:update'
      ),
      (
        'OPERATIONAL_MANAGER',
        'catalog:price:approve'
      ),
      ('OPERATIONAL_MANAGER', 'orders:read'),
      ('OPERATIONAL_MANAGER', 'orders:place'),
      ('OPERATIONAL_MANAGER', 'orders:settle'),
      (
        'OPERATIONAL_MANAGER',
        'orders:discount:apply'
      ),
      (
        'OPERATIONAL_MANAGER',
        'orders:comp:waive'
      ),
      ('OPERATIONAL_MANAGER', 'orders:refund'),
      ('OPERATIONAL_MANAGER', 'ledger:read'),
      (
        'OPERATIONAL_MANAGER',
        'staff:roles:manage'
      ),
      ('OPERATIONAL_MANAGER', 'staff:manage'),
      (
        'BRANCH_MANAGER',
        'branch:settings:manage'
      ),
      (
        'BRANCH_MANAGER',
        'branch:status:manage'
      ),
      (
        'BRANCH_MANAGER',
        'branch:whitelist:manage'
      ),
      ('BRANCH_MANAGER', 'catalog:menu:manage'),
      (
        'BRANCH_MANAGER',
        'catalog:price:update'
      ),
      ('BRANCH_MANAGER', 'orders:read'),
      ('BRANCH_MANAGER', 'orders:place'),
      ('BRANCH_MANAGER', 'orders:settle'),
      (
        'BRANCH_MANAGER',
        'orders:discount:apply'
      ),
      ('BRANCH_MANAGER', 'orders:comp:waive'),
      ('BRANCH_MANAGER', 'orders:refund'),
      ('BRANCH_MANAGER', 'staff:roles:manage'),
      ('BRANCH_MANAGER', 'staff:manage'),
      (
        'SHIFT_SUPERVISOR',
        'branch:status:manage'
      ),
      ('SHIFT_SUPERVISOR', 'orders:read'),
      ('SHIFT_SUPERVISOR', 'orders:place'),
      ('SHIFT_SUPERVISOR', 'orders:settle'),
      (
        'SHIFT_SUPERVISOR',
        'orders:discount:apply'
      ),
      ('CASHIER', 'orders:read'),
      ('CASHIER', 'orders:place'),
      ('CASHIER', 'orders:settle'),
      ('KITCHEN_STAFF', 'orders:read'),
      ('STAFF', 'branch:status:manage'),
      ('STAFF', 'orders:read'),
      ('STAFF', 'orders:place'),
      ('STAFF', 'orders:settle')
  ) AS perm_def (role_name, permission) ON sr."name" = perm_def.role_name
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
      )
  ) AS assign_def (staff_id, branch_id, is_primary)
  JOIN "BrandStaff" rs ON rs."id" = assign_def.staff_id::UUID
ON CONFLICT DO NOTHING;
