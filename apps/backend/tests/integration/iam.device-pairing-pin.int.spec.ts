import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('iam.device-pairing-pin — Subdomain OTP Device Gate, PIN Login Lockout & Revocation', () => {
  const posHost = 'pos-pizza-hut.localhost:3001';
  const hostHeaders = {
    host: posHost,
  };

  let ownerToken = '';
  let pairedDeviceId = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    ownerToken = await loginPosStaff(client);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('rejects PIN login on unpaired device (403) and blocks cross-tenant subdomain mismatch (403)', async () => {
    const unpairedCtx = await client.get('/api/pos/device/context', {
      headers: hostHeaders,
    });
    expect(unpairedCtx.status).toBe(200);
    expect(unpairedCtx.body).toMatchObject({
      status: 'UNPAIRED',
      brandHandle: 'pizza-hut',
    });

    const unauthPin = await client.post(
      '/api/pos/auth/pin-login',
      {
        staffCode: '101',
        pin: '1234',
      },
      {
        headers: hostHeaders,
      },
    );
    expect(unauthPin.status).toBe(403);

    const mismatchPair = await client.post(
      '/api/pos/device/pair/request',
      {
        brandHandle: 'zaras-kitchen',
        staffIdentifier: 'tom',
        terminalLabel: 'Spoofed Till',
      },
      {
        headers: hostHeaders,
      },
    );
    expect(mismatchPair.status).toBe(403);
  });

  it('pairs terminal via manager OTP, sets staff PIN, authenticates via PIN, and enforces 5-attempt lockout', async () => {
    const reqPair = await client.post<{
      pairingSessionId: string;
      devOtpPreview: string;
    }>(
      '/api/pos/device/pair/request',
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        staffIdentifier: 'tom',
        terminalLabel: `Till ${randomUUID().slice(0, 4)}`,
        terminalMode: 'POS',
      },
      {
        headers: hostHeaders,
      },
    );
    expect(reqPair.status).toBe(200);
    expect(reqPair.body.devOtpPreview).toMatch(/^[0-9]{6}$/);

    const badOtp = await client.post(
      '/api/pos/device/pair/verify',
      {
        pairingSessionId: reqPair.body.pairingSessionId,
        otpCode: '000000',
      },
      {
        headers: hostHeaders,
      },
    );
    expect(badOtp.status).toBe(401);

    const verifyOk = await client.post<{
      deviceId: string;
      branchId: string;
    }>(
      '/api/pos/device/pair/verify',
      {
        pairingSessionId: reqPair.body.pairingSessionId,
        otpCode: reqPair.body.devOtpPreview,
      },
      {
        headers: hostHeaders,
        useCookies: true,
      },
    );
    expect(verifyOk.status).toBe(200);
    expect(client.getCookieHeader()).toContain('pos_device_token=');
    pairedDeviceId = verifyOk.body.deviceId;
    expect(verifyOk.body.branchId).toBe(SEED_IDS.CLIFTON_BRANCH);

    const gateBlocked = await client.get('/api/pos/orders', {
      token: ownerToken,
      headers: {
        ...hostHeaders,
        'X-Enforce-Device-Gate': 'true',
      },
    });
    expect(gateBlocked.status).toBe(403);
    expect(gateBlocked.body).toMatchObject({
      code: 'DEVICE_UNPAIRED',
    });

    const gateAllowed = await client.get('/api/pos/orders', {
      token: ownerToken,
      useCookies: true,
      headers: {
        ...hostHeaders,
        'X-Enforce-Device-Gate': 'true',
      },
    });
    expect(gateAllowed.status).toBe(200);

    const previousFlag = process.env.POS_ENFORCE_DEVICE_PAIRING;
    process.env.POS_ENFORCE_DEVICE_PAIRING = 'true';
    try {
      const envBlocked = await client.get('/api/pos/orders', {
        token: ownerToken,
        headers: hostHeaders,
      });
      expect(envBlocked.status).toBe(403);
      expect(envBlocked.body).toMatchObject({
        code: 'DEVICE_UNPAIRED',
      });

      const envAllowed = await client.get('/api/pos/orders', {
        token: ownerToken,
        useCookies: true,
        headers: hostHeaders,
      });
      expect(envAllowed.status).toBe(200);
    } finally {
      if (previousFlag === undefined) {
        delete process.env.POS_ENFORCE_DEVICE_PAIRING;
      } else {
        process.env.POS_ENFORCE_DEVICE_PAIRING = previousFlag;
      }
    }

    const pairedCtx = await client.get('/api/pos/device/context', {
      useCookies: true,
      headers: hostHeaders,
    });
    expect(pairedCtx.status).toBe(200);
    expect(pairedCtx.body).toMatchObject({
      status: 'PAIRED',
      brandHandle: 'pizza-hut',
      branchId: SEED_IDS.CLIFTON_BRANCH,
    });

    const staffCode = String(Math.floor(1000 + Math.random() * 8999));
    const setPin = await client.patch(
      `/api/pos/staff/${SEED_IDS.TOM_STAFF}/pin`,
      {
        staffCode,
        pin: '2468',
      },
      {
        token: ownerToken,
      },
    );
    expect(setPin.status).toBe(200);

    const pinOk = await client.post<{
      token: string;
      staff: {
        activeBranchId: string;
      };
    }>(
      '/api/pos/auth/pin-login',
      {
        staffCode,
        pin: '2468',
      },
      {
        useCookies: true,
        headers: hostHeaders,
      },
    );
    expect(pinOk.status).toBe(200);
    expect(pinOk.body.token).toBeTruthy();
    expect(pinOk.body.staff.activeBranchId).toBe(SEED_IDS.CLIFTON_BRANCH);

    for (let i = 0; i < 5; i += 1) {
      const failRes = await client.post(
        '/api/pos/auth/pin-login',
        {
          staffCode,
          pin: '9999',
        },
        {
          useCookies: true,
          headers: hostHeaders,
        },
      );
      expect(failRes.status).toBe(i === 4 ? 403 : 401);
    }
  });

  it('lists paired branch terminals, supports dev-pair shortcut, and locks out revoked device (REVOKED)', async () => {
    const devClient = createInProcessHttpClient();
    const devPairRes = await devClient.post(
      '/api/pos/devices/dev-pair',
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        staffIdentifier: 'tom',
        terminalLabel: `Dev Till ${randomUUID().slice(0, 4)}`,
      },
      {
        useCookies: true,
        headers: hostHeaders,
      },
    );
    expect(devPairRes.status).toBe(200);
    expect(devClient.getCookieHeader()).toContain('pos_device_token=');

    const listRes = await client.get<{
      devices: Array<{
        id: string;
        status: string;
      }>;
    }>(`/api/pos/devices?branchId=${SEED_IDS.CLIFTON_BRANCH}`, {
      token: ownerToken,
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.devices.some((d) => d.id === pairedDeviceId && d.status === 'ACTIVE')).toBe(
      true,
    );

    const revokeRes = await client.post(`/api/pos/devices/${pairedDeviceId}/revoke`, undefined, {
      token: ownerToken,
    });
    expect(revokeRes.status).toBe(200);

    const revokedOrderAttempt = await client.get('/api/pos/orders', {
      token: ownerToken,
      useCookies: true,
      headers: hostHeaders,
    });
    expect(revokedOrderAttempt.status).toBe(403);
    expect(revokedOrderAttempt.body).toMatchObject({
      code: 'DEVICE_REVOKED',
    });

    const revokedCtx = await client.get('/api/pos/device/context', {
      useCookies: true,
      headers: hostHeaders,
    });
    expect(revokedCtx.status).toBe(200);
    expect(revokedCtx.body).toMatchObject({
      status: 'REVOKED',
    });
  });
});
