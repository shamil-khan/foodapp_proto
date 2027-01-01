import { randomUUID } from 'node:crypto';
import { BrandBranchTable, pgPool, redisClient, sqlUpdate } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('orders.core-pos-offline — Core Ordering, Offline POS Sync, KDS & Lifecycle Concurrency', () => {
  let ownerToken = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    ownerToken = await loginPosStaff(client);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('syncs offline POS batch with tips & customer loyalty, and rejects missing menu items (404)', async () => {
    const clientOrderId = `POS-TIP-${randomUUID().slice(0, 8)}`;
    const syncOk = await client.post<{
      syncedCount: number;
      results: Array<{
        orderId: string;
        status: string;
      }>;
    }>(
      '/api/pos/orders/sync',
      {
        orders: [
          {
            clientOrderId,
            posTerminalId: 'POS-FLOOR-02',
            posReceiptNumber: 'RCP-7701',
            occurredAt: new Date().toISOString(),
            orderSource: 'POS',
            paymentMethod: 'CARD_TERMINAL',
            customerId: SEED_IDS.CUSTOMER_ALICE,
            tipAmount: 2.5,
            items: [
              {
                catalogItemId: SEED_IDS.MARGHERITA_ITEM,
                quantity: 2,
              },
            ],
          },
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(syncOk.status).toBe(200);
    expect(syncOk.body.syncedCount).toBe(1);

    const detail = await client.get(`/api/orders/${syncOk.body.results[0]?.orderId}`, {
      token: ownerToken,
    });
    expect(detail.status).toBe(200);

    const missingItemSync = await client.post(
      '/api/pos/orders/sync',
      {
        orders: [
          {
            clientOrderId: `POS-MISS-${randomUUID().slice(0, 8)}`,
            posTerminalId: 'POS-FLOOR-02',
            posReceiptNumber: 'RCP-7702',
            occurredAt: new Date().toISOString(),
            orderSource: 'POS',
            paymentMethod: 'CASH',
            items: [
              {
                catalogItemId: SEED_IDS.NON_EXISTENT,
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
    expect(missingItemSync.status).toBe(404);
  });

  it('enforces order lifecycle transitions, optimistic rowVersion lock (409), and EXTERNAL_3PL courier dispatch', async () => {
    const bCols = BrandBranchTable.cols;
    const updBranch = sqlUpdate(BrandBranchTable)
      .set({
        deliveryMode: 'EXTERNAL_3PL',
        deliveryProviderCode: 'stuart',
      })
      .whereEq(bCols.id, SEED_IDS.CLIFTON_BRANCH)
      .compile();
    await pgPool.query(updBranch.text, Array.from(updBranch.params));
    const placed = await client.post<{
      orderId: string;
    }>(
      '/api/pos/orders',
      {
        orderSource: 'ONLINE_DELIVERY',
        customerId: SEED_IDS.CUSTOMER_ALICE,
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

    const staleLock = await client.patch(
      `/api/orders/${orderId}/status`,
      {
        toStatus: 'ACCEPTED',
        expectedRowVersion: 99,
      },
      {
        token: ownerToken,
      },
    );
    expect(staleLock.status).toBe(409);

    for (const toStatus of [
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
    ] as const) {
      const step = await client.patch(
        `/api/orders/${orderId}/status`,
        {
          toStatus,
        },
        {
          token: ownerToken,
        },
      );
      expect(step.status).toBe(200);
    }

    const cancelAfterDispatch = await client.patch(
      `/api/orders/${orderId}/status`,
      {
        toStatus: 'CANCELLED',
        reason: 'Late customer cancel attempt',
      },
      {
        token: ownerToken,
      },
    );
    expect(cancelAfterDispatch.status).toBe(409);

    const detail = await client.get<{
      deliveryProviderCode: string | null;
      externalDeliveryId: string | null;
    }>(`/api/orders/${orderId}`, {
      token: ownerToken,
    });
    expect(detail.status).toBe(200);
    expect(detail.body.deliveryProviderCode).toBe('stuart');
    expect(detail.body.externalDeliveryId).toBeTruthy();
  });

  it('evaluates promo code edge cases (unknown promo 404, takeaway zero delivery fee) in PreviewOrder', async () => {
    const takeawayPreview = await client.post<{
      deliveryFee: string;
      promoDiscount: string;
    }>('/api/orders/preview', {
      branchId: SEED_IDS.CLIFTON_BRANCH,
      orderSource: 'TAKEAWAY',
      promoCode: 'UKLAUNCH20',
      items: [
        {
          catalogItemId: SEED_IDS.MARGHERITA_ITEM,
          quantity: 2,
        },
      ],
    });
    expect(takeawayPreview.status).toBe(200);
    expect(takeawayPreview.body.deliveryFee).toBe('0.00');
    expect(Number(takeawayPreview.body.promoDiscount)).toBeGreaterThan(0);

    const badPromo = await client.post('/api/orders/preview', {
      branchId: SEED_IDS.CLIFTON_BRANCH,
      orderSource: 'DINE_IN',
      promoCode: 'DOES_NOT_EXIST_99',
      items: [
        {
          catalogItemId: SEED_IDS.MARGHERITA_ITEM,
          quantity: 1,
        },
      ],
    });
    expect(badPromo.status).toBe(404);
  });
});
