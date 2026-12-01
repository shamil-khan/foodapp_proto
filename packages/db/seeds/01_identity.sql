INSERT INTO
  "User" (
    "id",
    "email",
    "name",
    "emailVerified",
    "role",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    '00000000-0000-4000-8000-000000000001',
    'john@example.com',
    'John',
    TRUE,
    'PLATFORM_ADMIN',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'tom@example.com',
    'Tom',
    TRUE,
    'PLATFORM_ADMIN',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '11111111-1111-4111-8111-111111111111',
    'zara@example.com',
    'Zara',
    TRUE,
    'CUSTOMER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '11111111-1111-4111-8111-111111111112',
    'amy@example.com',
    'Amy',
    TRUE,
    'CUSTOMER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '11111111-1111-4111-8111-111111111113',
    'mia@example.com',
    'Mia',
    TRUE,
    'CUSTOMER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '11111111-1111-4111-8111-111111111114',
    'ben@example.com',
    'Ben',
    TRUE,
    'CUSTOMER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '11111111-1111-4111-8111-111111111115',
    'ella@example.com',
    'Ella',
    TRUE,
    'CUSTOMER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '22222222-2222-4222-8222-222222222221',
    'sam@example.com',
    'Sam',
    TRUE,
    'DRIVER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'leo@example.com',
    'Leo',
    TRUE,
    'DRIVER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '22222222-2222-4222-8222-222222222223',
    'max@example.com',
    'Max',
    TRUE,
    'DRIVER',
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT ("email") DO NOTHING;


INSERT INTO
  "DriverProfile" (
    "id",
    "userId",
    "licenseNo",
    "vehicleType",
    "isAvailable",
    "activePostcodeSectors",
    "createdBy",
    "updatedBy"
  )
VALUES
  (
    '33333333-3333-4333-8333-333333333331',
    '22222222-2222-4222-8222-222222222221',
    'DVLA-001',
    'Electric Moped',
    TRUE,
    ARRAY['E1', 'SW1A', 'E2'],
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '33333333-3333-4333-8333-333333333332',
    '22222222-2222-4222-8222-222222222222',
    'DVLA-002',
    'E-Bike',
    TRUE,
    ARRAY['M3', 'M20'],
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  ),
  (
    '33333333-3333-4333-8333-333333333333',
    '22222222-2222-4222-8222-222222222223',
    'DVLA-003',
    'Electric Moped',
    TRUE,
    ARRAY['BS8', 'B15', 'B91'],
    pg_temp.seed_actor (),
    pg_temp.seed_actor ()
  )
ON CONFLICT ("userId") DO NOTHING;
