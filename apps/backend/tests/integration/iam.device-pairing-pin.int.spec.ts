import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@/app';

const app = createApp();

function extractCookieHeader(res: Response): string {
  const setCookies = res.headers.getSetCookie?.() ?? [];
  return setCookies
    .map((raw) => raw.split(';')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
}

describe('iam.device-pairing-pin — Subdomain OTP Device Gate, PIN Login Lockout & Revocation', () => {
  const cliftonBranchId = 'b0000000-0000-4000-8000-000000000006';
  const tomStaffId = 'c0000000-0000-4000-8000-000000000007';
  const posHost = 'pos-pizza-hut.localhost:3001';

  let ownerToken = '';
  let deviceCookie = '';
  let pairedDeviceId = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();

    const loginRes = await app.request('/api/pos/auth/login', {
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
    expect(loginRes.status).toBe(200);
    ownerToken = (
      (await loginRes.json()) as {
        token: string;
      }
    ).token;
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('rejects PIN login on unpaired device (403) and blocks cross-tenant subdomain mismatch (403)', async () => {
    const unpairedCtx = await app.request('/api/pos/device/context', {
      headers: {
        host: posHost,
      },
    });
    expect(unpairedCtx.status).toBe(200);
    expect(await unpairedCtx.json()).toMatchObject({
      status: 'UNPAIRED',
      brandHandle: 'pizza-hut',
    });

    const unauthPin = await app.request('/api/pos/auth/pin-login', {
      method: 'POST',
      headers: {
        host: posHost,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        staffCode: '101',
        pin: '1234',
      }),
    });
    expect(unauthPin.status).toBe(403);

    const mismatchPair = await app.request('/api/pos/device/pair/request', {
      method: 'POST',
      headers: {
        host: posHost,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        brandHandle: 'zaras-kitchen',
        staffIdentifier: 'tom',
        terminalLabel: 'Spoofed Till',
      }),
    });
    expect(mismatchPair.status).toBe(403);
  });

  it('pairs terminal via manager OTP, sets staff PIN, authenticates via PIN, and enforces 5-attempt lockout', async () => {
    const reqPair = await app.request('/api/pos/device/pair/request', {
      method: 'POST',
      headers: {
        host: posHost,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        branchId: cliftonBranchId,
        staffIdentifier: 'tom',
        terminalLabel: `Till ${randomUUID().slice(0, 4)}`,
        terminalMode: 'POS',
      }),
    });
    expect(reqPair.status).toBe(200);
    const pairBody = (await reqPair.json()) as {
      pairingSessionId: string;
      devOtpPreview: string;
    };
    expect(pairBody.devOtpPreview).toMatch(/^[0-9]{6}$/);

    const badOtp = await app.request('/api/pos/device/pair/verify', {
      method: 'POST',
      headers: {
        host: posHost,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        pairingSessionId: pairBody.pairingSessionId,
        otpCode: '000000',
      }),
    });
    expect(badOtp.status).toBe(401);

    const verifyOk = await app.request('/api/pos/device/pair/verify', {
      method: 'POST',
      headers: {
        host: posHost,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        pairingSessionId: pairBody.pairingSessionId,
        otpCode: pairBody.devOtpPreview,
      }),
    });
    expect(verifyOk.status).toBe(200);
    deviceCookie = extractCookieHeader(verifyOk);
    expect(deviceCookie).toContain('pos_device_token=');
    const verifyData = (await verifyOk.json()) as {
      deviceId: string;
      branchId: string;
    };
    pairedDeviceId = verifyData.deviceId;
    expect(verifyData.branchId).toBe(cliftonBranchId);

    // Verify Option C pairedTerminal gate via per-request header override
    const gateBlocked = await app.request('/api/pos/orders', {
      headers: {
        host: posHost,
        authorization: `Bearer ${ownerToken}`,
        'X-Enforce-Device-Gate': 'true',
      },
    });
    expect(gateBlocked.status).toBe(403);
    expect(await gateBlocked.json()).toMatchObject({
      code: 'DEVICE_UNPAIRED',
    });

    const gateAllowed = await app.request('/api/pos/orders', {
      headers: {
        host: posHost,
        authorization: `Bearer ${ownerToken}`,
        cookie: deviceCookie,
        'X-Enforce-Device-Gate': 'true',
      },
    });
    expect(gateAllowed.status).toBe(200);

    // Verify Option C pairedTerminal gate when POS_ENFORCE_DEVICE_PAIRING=true globally
    const previousFlag = process.env.POS_ENFORCE_DEVICE_PAIRING;
    process.env.POS_ENFORCE_DEVICE_PAIRING = 'true';
    try {
      const envBlocked = await app.request('/api/pos/orders', {
        headers: {
          host: posHost,
          authorization: `Bearer ${ownerToken}`,
        },
      });
      expect(envBlocked.status).toBe(403);
      expect(await envBlocked.json()).toMatchObject({
        code: 'DEVICE_UNPAIRED',
      });

      const envAllowed = await app.request('/api/pos/orders', {
        headers: {
          host: posHost,
          authorization: `Bearer ${ownerToken}`,
          cookie: deviceCookie,
        },
      });
      expect(envAllowed.status).toBe(200);
    } finally {
      if (previousFlag === undefined) {
        delete process.env.POS_ENFORCE_DEVICE_PAIRING;
      } else {
        process.env.POS_ENFORCE_DEVICE_PAIRING = previousFlag;
      }
    }

    const pairedCtx = await app.request('/api/pos/device/context', {
      headers: {
        host: posHost,
        cookie: deviceCookie,
      },
    });
    expect(pairedCtx.status).toBe(200);
    expect(await pairedCtx.json()).toMatchObject({
      status: 'PAIRED',
      brandHandle: 'pizza-hut',
      branchId: cliftonBranchId,
    });

    const staffCode = String(Math.floor(1000 + Math.random() * 8999));
    const setPin = await app.request(`/api/pos/staff/${tomStaffId}/pin`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        staffCode,
        pin: '2468',
      }),
    });
    expect(setPin.status).toBe(200);

    const pinOk = await app.request('/api/pos/auth/pin-login', {
      method: 'POST',
      headers: {
        host: posHost,
        cookie: deviceCookie,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        staffCode,
        pin: '2468',
      }),
    });
    expect(pinOk.status).toBe(200);
    const pinBody = (await pinOk.json()) as {
      token: string;
      staff: {
        activeBranchId: string;
      };
    };
    expect(pinBody.token).toBeTruthy();
    expect(pinBody.staff.activeBranchId).toBe(cliftonBranchId);

    for (let i = 0; i < 5; i += 1) {
      const failRes = await app.request('/api/pos/auth/pin-login', {
        method: 'POST',
        headers: {
          host: posHost,
          cookie: deviceCookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          staffCode,
          pin: '9999',
        }),
      });
      expect(failRes.status).toBe(i === 4 ? 403 : 401);
    }
  });

  it('lists paired branch terminals, supports dev-pair shortcut, and locks out revoked device (REVOKED)', async () => {
    const devPairRes = await app.request('/api/pos/devices/dev-pair', {
      method: 'POST',
      headers: {
        host: posHost,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        branchId: cliftonBranchId,
        staffIdentifier: 'tom',
        terminalLabel: `Dev Till ${randomUUID().slice(0, 4)}`,
      }),
    });
    expect(devPairRes.status).toBe(200);
    expect(extractCookieHeader(devPairRes)).toContain('pos_device_token=');

    const listRes = await app.request(`/api/pos/devices?branchId=${cliftonBranchId}`, {
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      devices: Array<{
        id: string;
        status: string;
      }>;
    };
    expect(listBody.devices.some((d) => d.id === pairedDeviceId && d.status === 'ACTIVE')).toBe(
      true,
    );

    const revokeRes = await app.request(`/api/pos/devices/${pairedDeviceId}/revoke`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    expect(revokeRes.status).toBe(200);

    // Even when POS_ENFORCE_DEVICE_PAIRING=false in dev, a revoked device cookie is still rejected
    const revokedOrderAttempt = await app.request('/api/pos/orders', {
      headers: {
        host: posHost,
        authorization: `Bearer ${ownerToken}`,
        cookie: deviceCookie,
      },
    });
    expect(revokedOrderAttempt.status).toBe(403);
    expect(await revokedOrderAttempt.json()).toMatchObject({
      code: 'DEVICE_REVOKED',
    });

    const revokedCtx = await app.request('/api/pos/device/context', {
      headers: {
        host: posHost,
        cookie: deviceCookie,
      },
    });
    expect(revokedCtx.status).toBe(200);
    expect(await revokedCtx.json()).toMatchObject({
      status: 'REVOKED',
    });
  });
});
