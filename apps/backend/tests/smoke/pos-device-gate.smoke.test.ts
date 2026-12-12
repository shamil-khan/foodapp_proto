import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@/app';

const app = createApp();

describe('POS Device Provisioning Request & Platform Admin Fulfillment Smoke Flow', () => {
  const cliftonBranchId = 'b0000000-0000-4000-8000-000000000006';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('submits a branch hardware provisioning request (201) and fulfills it as PLATFORM_ADMIN (200)', async () => {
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
    const ownerToken = (
      (await ownerLogin.json()) as {
        token: string;
      }
    ).token;

    const createReq = await app.request('/api/pos/device-provisioning-requests', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        branchId: cliftonBranchId,
        quantity: 2,
        terminalMode: 'KDS',
        hardwareNotes: 'Wall-mounted kitchen screen',
        shippingAddress: '42 Whiteladies Rd, Clifton, Bristol BS8 2LG',
      }),
    });
    expect(createReq.status).toBe(201);
    const { requestId } = (await createReq.json()) as {
      requestId: string;
    };
    expect(requestId).toBeTruthy();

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
    const adminToken = (
      (await adminLogin.json()) as {
        token: string;
      }
    ).token;

    const fulfillRes = await app.request(
      `/api/admin/device-provisioning-requests/${requestId}/fulfill`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          labelPrefix: 'Clifton KDS',
        }),
      },
    );
    expect(fulfillRes.status).toBe(200);
    const fulfillBody = (await fulfillRes.json()) as {
      devices: Array<{
        deviceCode: string;
        rawDeviceToken: string;
        terminalMode: string;
      }>;
    };
    expect(fulfillBody.devices).toHaveLength(2);
    expect(fulfillBody.devices[0]?.terminalMode).toBe('KDS');
    expect(fulfillBody.devices[0]?.rawDeviceToken).toHaveLength(64);
  });
});
