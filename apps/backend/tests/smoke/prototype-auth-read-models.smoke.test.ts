import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPlatformAdmin, loginPosStaff } from '../helpers/api-client';
import { SEED_CREDENTIALS, SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('prototype-auth-read-models — Customer Phone Login, Admin Login, Staff Username & Read Lists', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('authenticates customer via mobile number and lists customer orders via GET /api/orders/me', async () => {
    const loginRes = await client.post<{
      token: string;
      customer: {
        phoneNumber: string;
      };
    }>('/api/auth/customer/phone-login', {
      phoneNumber: '+447700900555',
      name: 'Prototype Guest',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();
    expect(loginRes.body.customer.phoneNumber).toBe('+447700900555');

    const meRes = await client.get('/api/me', {
      token: loginRes.body.token,
    });
    expect(meRes.status).toBe(200);

    const ordersRes = await client.get<{
      orders: unknown[];
    }>('/api/orders/me', {
      token: loginRes.body.token,
    });
    expect(ordersRes.status).toBe(200);
    expect(Array.isArray(ordersRes.body.orders)).toBe(true);
  });

  it('authenticates platform admin and lists all brands via GET /api/admin/brands', async () => {
    const adminToken = await loginPlatformAdmin(client);

    const brandsRes = await client.get<{
      brands: Array<{
        handle: string;
      }>;
    }>('/api/admin/brands', {
      token: adminToken,
    });
    expect(brandsRes.status).toBe(200);
    expect(brandsRes.body.brands.length).toBeGreaterThanOrEqual(5);
  });

  it('provisions username-only staff, logs in by username, and lists branches, staff & categories', async () => {
    const token = await loginPosStaff(client);

    expect(
      (
        await client.get('/api/pos/brands/branches', {
          token,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.get('/api/pos/catalog/categories', {
          token,
        })
      ).status,
    ).toBe(200);

    const rolesRes = await client.get<{
      roles: Array<{
        id: string;
        name: string;
      }>;
    }>('/api/pos/roles', {
      token,
    });
    const cashierRoleId = rolesRes.body.roles.find((r) => r.name === 'CASHIER')?.id ?? '';

    const uniqueUser = `cashier_${Date.now()}`;
    const createStaffRes = await client.post(
      '/api/pos/staff',
      {
        fullName: 'Floor Cashier',
        username: uniqueUser,
        password: 'ShiftPass123!',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        roleId: cashierRoleId,
      },
      {
        token,
      },
    );
    expect(createStaffRes.status).toBe(201);

    expect(
      (
        await client.get('/api/pos/staff', {
          token,
        })
      ).status,
    ).toBe(200);

    const staffToken = await loginPosStaff(client, {
      brandHandle: SEED_CREDENTIALS.TOM_OWNER.brandHandle,
      identifier: uniqueUser,
      password: 'ShiftPass123!',
    });

    expect(
      (
        await client.get('/api/me', {
          token: staffToken,
        })
      ).status,
    ).toBe(200);
  });
});
