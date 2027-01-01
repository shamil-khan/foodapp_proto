import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPlatformAdmin, loginPosStaff } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

describe('Brand-Authorized JIT Support Tickets & Elevation Smoke Flow', () => {
  const client = createInProcessHttpClient();
  let ownerToken = '';
  let adminToken = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    ownerToken = await loginPosStaff(client);
    adminToken = await loginPlatformAdmin(client);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('creates JIT support ticket (201), elevates platform admin request (200), lists tickets, and revokes (200)', async () => {
    const branchRes = await client.post<{
      branchId: string;
    }>(
      '/api/pos/brands/branches',
      {
        name: `Support Target Branch ${Date.now()}`,
        city: 'Bristol',
        postcodeSector: 'BS8',
        streetAddress: '99 Whiteladies Rd, Bristol BS8 2NT',
        contactPersonName: 'Tom',
        contactPersonPhone: '+44-117-496-0900',
      },
      {
        token: ownerToken,
      },
    );
    expect(branchRes.status).toBe(201);
    const targetBranchId = branchRes.body.branchId;
    const created = await client.post<{
      ticketId: string;
      status: string;
      expiresAt: string;
    }>(
      '/api/pos/support-tickets',
      {
        branchId: targetBranchId,
        assignedPlatformUserId: SEED_IDS.PLATFORM_ADMIN,
        scopePermission: 'platform:support:branch-override',
        reason: 'Smoke test emergency branch status intervention',
        expiresInHours: 2,
      },
      {
        token: ownerToken,
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('APPROVED');
    const { ticketId } = created.body;

    // Platform admin can invoke elevated branch status endpoint when presenting X-Support-Ticket-Id
    const elevatedCheck = await client.patch(
      `/api/pos/brands/branches/${targetBranchId}/status`,
      {
        operationalStatus: 'OPEN',
        reason: 'Verified open via JIT support ticket',
      },
      {
        token: adminToken,
        headers: {
          'X-Support-Ticket-Id': ticketId,
          'X-Support-Brand-Id': SEED_IDS.PIZZA_HUT_BRAND,
          'X-Support-Branch-Id': targetBranchId,
        },
      },
    );
    expect(elevatedCheck.status).toBe(200);

    // Owner lists brand support tickets and sees the newly created ticket
    const listRes = await client.get<{
      tickets: Array<{
        id: string;
        status: string;
      }>;
    }>('/api/pos/support-tickets', {
      token: ownerToken,
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.tickets.some((t) => t.id === ticketId && t.status === 'APPROVED')).toBe(
      true,
    );

    // Owner revokes ticket immediately
    const revokeRes = await client.patch<{
      success: boolean;
    }>(`/api/pos/support-tickets/${ticketId}/revoke`, undefined, {
      token: ownerToken,
    });
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.success).toBe(true);

    // Presenting revoked ticket must fail with 403
    const postRevokeAttempt = await client.patch(
      `/api/pos/brands/branches/${targetBranchId}/status`,
      {
        operationalStatus: 'OPEN',
      },
      {
        token: adminToken,
        headers: {
          'X-Support-Ticket-Id': ticketId,
          'X-Support-Brand-Id': SEED_IDS.PIZZA_HUT_BRAND,
          'X-Support-Branch-Id': targetBranchId,
        },
      },
    );
    expect(postRevokeAttempt.status).toBe(403);
  });
});
