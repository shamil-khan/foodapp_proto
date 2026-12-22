import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPlatformAdmin, loginPosStaff } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('POS Device Provisioning Request & Platform Admin Fulfillment Smoke Flow', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('submits a branch hardware provisioning request (201) and fulfills it as PLATFORM_ADMIN (200)', async () => {
    const ownerToken = await loginPosStaff(client);

    const createReq = await client.post<{
      requestId: string;
    }>(
      '/api/pos/device-provisioning-requests',
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        quantity: 2,
        terminalMode: 'KDS',
        hardwareNotes: 'Wall-mounted kitchen screen',
        shippingAddress: '42 Whiteladies Rd, Clifton, Bristol BS8 2LG',
      },
      {
        token: ownerToken,
      },
    );
    expect(createReq.status).toBe(201);
    const { requestId } = createReq.body;
    expect(requestId).toBeTruthy();

    const adminToken = await loginPlatformAdmin(client);

    const fulfillRes = await client.post<{
      devices: Array<{
        deviceCode: string;
        rawDeviceToken: string;
        terminalMode: string;
      }>;
    }>(
      `/api/admin/device-provisioning-requests/${requestId}/fulfill`,
      {
        labelPrefix: 'Clifton KDS',
      },
      {
        token: adminToken,
      },
    );
    expect(fulfillRes.status).toBe(200);
    expect(fulfillRes.body.devices).toHaveLength(2);
    expect(fulfillRes.body.devices[0]?.terminalMode).toBe('KDS');
    expect(fulfillRes.body.devices[0]?.rawDeviceToken).toHaveLength(64);
  });
});
