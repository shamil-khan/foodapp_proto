import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@/app';

const app = createApp();

describe('prototype-auth-read-models — Customer Phone Login, Admin Login, Staff Username & Read Lists', () => {
  const cliftonBranchId = 'b0000000-0000-4000-8000-000000000006';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('authenticates customer via mobile number and lists customer orders via GET /api/orders/me', async () => {
    const loginRes = await app.request('/api/auth/customer/phone-login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        phoneNumber: '+447700900555',
        name: 'Prototype Guest',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as {
      token: string;
      customer: {
        phoneNumber: string;
      };
    };
    expect(loginBody.token).toBeTruthy();
    expect(loginBody.customer.phoneNumber).toBe('+447700900555');

    const meRes = await app.request('/api/me', {
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });
    expect(meRes.status).toBe(200);

    const ordersRes = await app.request('/api/orders/me', {
      headers: {
        authorization: `Bearer ${loginBody.token}`,
      },
    });
    expect(ordersRes.status).toBe(200);
    const ordersBody = (await ordersRes.json()) as {
      orders: unknown[];
    };
    expect(Array.isArray(ordersBody.orders)).toBe(true);
  });

  it('authenticates platform admin and lists all brands via GET /api/admin/brands', async () => {
    const adminLogin = await app.request('/api/admin/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        email: 'john@example.com',
        password: 'Password123!',
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminBody = (await adminLogin.json()) as {
      token: string;
    };
    expect(adminBody.token).toBeTruthy();

    const brandsRes = await app.request('/api/admin/brands', {
      headers: {
        authorization: `Bearer ${adminBody.token}`,
      },
    });
    expect(brandsRes.status).toBe(200);
    const brandsBody = (await brandsRes.json()) as {
      brands: Array<{
        handle: string;
      }>;
    };
    expect(brandsBody.brands.length).toBeGreaterThanOrEqual(5);
  });

  it('provisions username-only staff, logs in by username, and lists branches, staff & categories', async () => {
    const ownerLogin = await app.request('/api/pos/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        brandHandle: 'pizza-hut',
        identifier: 'tom',
        password: 'Password123!',
        branchId: cliftonBranchId,
      }),
    });
    expect(ownerLogin.status).toBe(200);
    const ownerBody = (await ownerLogin.json()) as {
      token: string;
    };
    const token = ownerBody.token;

    const branchesRes = await app.request('/api/pos/brands/branches', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(branchesRes.status).toBe(200);

    const categoriesRes = await app.request('/api/pos/catalog/categories', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(categoriesRes.status).toBe(200);

    const rolesRes = await app.request('/api/pos/roles', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    const rolesData = (await rolesRes.json()) as {
      roles: Array<{
        id: string;
        name: string;
      }>;
    };
    const cashierRoleId = rolesData.roles.find((r) => r.name === 'CASHIER')?.id ?? '';

    const uniqueUser = `cashier_${Date.now()}`;
    const createStaffRes = await app.request('/api/pos/staff', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: 'Floor Cashier',
        username: uniqueUser,
        password: 'ShiftPass123!',
        branchId: cliftonBranchId,
        roleId: cashierRoleId,
      }),
    });
    expect(createStaffRes.status).toBe(201);

    const staffListRes = await app.request('/api/pos/staff', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(staffListRes.status).toBe(200);

    const staffLoginRes = await app.request('/api/pos/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        brandHandle: 'pizza-hut',
        identifier: uniqueUser,
        password: 'ShiftPass123!',
      }),
    });
    expect(staffLoginRes.status).toBe(200);

    const staffMeRes = await app.request('/api/me', {
      headers: {
        authorization: `Bearer ${
          (
            (await staffLoginRes.json()) as {
              token: string;
            }
          ).token
        }`,
      },
    });
    expect(staffMeRes.status).toBe(200);
  });
});
