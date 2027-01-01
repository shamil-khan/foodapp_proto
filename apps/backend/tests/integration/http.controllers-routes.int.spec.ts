import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('http.controllers-routes — In-Process Controller, Middleware & Catalog/IAM/Billing/Loyalty Coverage', () => {
  let ownerToken = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    ownerToken = await loginPosStaff(client);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('exercises BrandController, CatalogController & PreviewOrderController in-process', async () => {
    expect((await client.get('/api/health')).status).toBe(200);
    expect((await client.get('/api/brands?search=Pizza')).status).toBe(200);
    expect((await client.get('/api/brands/pizza-hut')).status).toBe(200);
    expect((await client.get('/api/brands/pizza-hut/bristol/clifton')).status).toBe(200);
    expect((await client.get('/api/brands/pizza-hut/bristol/missing-slug')).status).toBe(404);
    expect((await client.get(`/api/catalog/branches/${SEED_IDS.CLIFTON_BRANCH}/menu`)).status).toBe(
      200,
    );
    expect(
      (await client.get(`/api/catalog/branches/${SEED_IDS.CLIFTON_BRANCH}/menu?tag=cheese`)).status,
    ).toBe(200);

    const preview = await client.post('/api/orders/preview', {
      branchId: SEED_IDS.CLIFTON_BRANCH,
      orderSource: 'ONLINE_DELIVERY',
      items: [
        {
          catalogItemId: SEED_IDS.MARGHERITA_ITEM,
          quantity: 1,
        },
      ],
    });
    expect(preview.status).toBe(200);

    expect(
      (
        await client.get('/api/pos/brands/branches', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.get('/api/pos/brands/recovery-key', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    const policy = await client.put(
      '/api/pos/catalog/pricing-policy',
      {
        menuPricingMode: 'THRESHOLD_HYBRID',
        maxDirectPriceDeltaPercent: 10,
        allowBranchLocalItems: true,
        maxDirectOrderDiscountPercent: 15,
        allowFullCompWaiveOff: false,
        requireReasonForCompOrDiscount: true,
        maxDirectRefundAmount: 25,
      },
      {
        token: ownerToken,
      },
    );
    expect(policy.status).toBe(200);

    const override = await client.put(
      `/api/pos/catalog/branches/${SEED_IDS.CLIFTON_BRANCH}/menu/${SEED_IDS.MARGHERITA_ITEM}`,
      {
        isIncluded: true,
        isAvailable: true,
        proposedPrice: 16.49,
      },
      {
        token: ownerToken,
      },
    );
    expect(override.status).toBe(200);
  });

  it('exercises IamController, SupportController, OrderController, BillingController & LoyaltyController in-process', async () => {
    expect(
      (
        await client.get('/api/me', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.get('/api/pos/roles/permissions', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.get('/api/pos/roles', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);

    const switched = await client.post(
      '/api/pos/auth/switch-branch',
      {
        targetBranchId: SEED_IDS.EDGBASTON_BRANCH,
      },
      {
        token: ownerToken,
      },
    );
    expect(switched.status).toBe(200);

    const createdRole = await client.post<{
      roleId: string;
    }>(
      '/api/pos/roles',
      {
        name: `COV_ROLE_${randomUUID().slice(0, 6)}`,
        permissions: [
          'orders:order:read',
          'orders:order:place',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(createdRole.status).toBe(201);
    const { roleId } = createdRole.body;

    expect(
      (
        await client.patch(
          `/api/pos/roles/${roleId}`,
          {
            permissions: [
              'orders:order:read',
            ],
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await client.delete(`/api/pos/roles/${roleId}`, {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);

    expect(
      (
        await client.get('/api/pos/support-tickets', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    const createdTicket = await client.post<{
      ticketId: string;
    }>(
      '/api/pos/support-tickets',
      {
        scopePermission: 'platform:support:catalog-override',
        reason: 'In-process controller coverage test ticket',
        expiresInHours: 2,
      },
      {
        token: ownerToken,
      },
    );
    expect(createdTicket.status).toBe(201);
    expect(
      (
        await client.patch(
          `/api/pos/support-tickets/${createdTicket.body.ticketId}/revoke`,
          undefined,
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    const placed = await client.post<{
      orderId: string;
    }>(
      '/api/pos/orders',
      {
        orderSource: 'DINE_IN',
        items: [
          {
            catalogItemId: SEED_IDS.MARGHERITA_ITEM,
            quantity: 1,
          },
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(placed.status).toBe(201);
    const { orderId } = placed.body;

    expect(
      (
        await client.get('/api/pos/orders', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.get(`/api/orders/${orderId}`, {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.post(
          `/api/pos/orders/${orderId}/settle`,
          {
            paymentMethod: 'CARD_TERMINAL',
            tipAmount: 1.0,
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await client.get('/api/billing/merchant', {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.post(
          '/api/billing/refunds',
          {
            orderId,
            amount: '5.00',
            reason: 'Partial goodwill refund',
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await client.patch(
          '/api/loyalty/governance',
          {
            issuerScope: 'MERCHANT',
            status: 'ACTIVE',
            statusReason: 'In-process controller coverage verification',
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);
  });

  it('exercises POS offline sync, staff branch-access, merchant settle & logout routes in-process', async () => {
    const syncRes = await client.post(
      '/api/pos/orders/sync',
      {
        orders: [
          {
            clientOrderId: `pos-cov-${randomUUID()}`,
            posTerminalId: 'POS-COV-01',
            posReceiptNumber: 'R-COV-01',
            occurredAt: new Date().toISOString(),
            orderSource: 'POS',
            paymentMethod: 'CASH',
            items: [
              {
                catalogItemId: SEED_IDS.MARGHERITA_ITEM,
                quantity: 1,
              },
            ],
          },
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(syncRes.status).toBe(200);

    const rolesRes = await client.get<{
      roles: Array<{
        id: string;
        name: string;
      }>;
    }>('/api/pos/roles', {
      token: ownerToken,
    });
    const ownerRoleId = rolesRes.body.roles.find((r) => r.name === 'BRAND_OWNER')?.id ?? '';

    const assign = await client.patch(
      `/api/pos/staff/${SEED_IDS.TOM_STAFF}/branch-access`,
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        roleId: ownerRoleId,
      },
      {
        token: ownerToken,
      },
    );
    expect(assign.status).toBe(403);

    const settleB2b = await client.post(
      `/api/billing/merchants/${SEED_IDS.PIZZA_HUT_BRAND}/settle`,
      {
        markPaidReference: `FPS-COV-${randomUUID().slice(0, 6)}`,
      },
      {
        token: ownerToken,
      },
    );
    expect([
      201,
      409,
    ]).toContain(settleB2b.status);

    const suspendRes = await client.post(
      `/api/pos/staff/${SEED_IDS.MAX_STAFF}/suspend`,
      {
        suspensionReason: 'In-process controller suspension check',
      },
      {
        token: ownerToken,
      },
    );
    expect(suspendRes.status).toBe(200);

    const reinstateRes = await client.post(
      `/api/pos/staff/${SEED_IDS.MAX_STAFF}/reinstate`,
      {
        auditReason: 'In-process controller restore check',
      },
      {
        token: ownerToken,
      },
    );
    expect(reinstateRes.status).toBe(200);

    expect(
      (
        await client.post('/api/pos/auth/logout', undefined, {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
  });
});
