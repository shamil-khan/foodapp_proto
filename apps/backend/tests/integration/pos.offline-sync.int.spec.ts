import { randomUUID } from 'node:crypto';
import { OrderTable, pgPool, redisClient, sqlSelect } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('pos.offline-sync — Offline POS Terminal Batch Sync & Deduplication', () => {
  let token = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    token = await loginPosStaff(client);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('inserts offline POS receipts once and deduplicates retries by clientOrderId', async () => {
    const clientOrderId = `POS01-${randomUUID().slice(0, 8)}`;
    const payload = {
      orders: [
        {
          clientOrderId,
          posTerminalId: 'POS01',
          posReceiptNumber: 'R-9001',
          occurredAt: new Date().toISOString(),
          orderSource: 'POS',
          paymentMethod: 'CARD_TERMINAL',
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 1,
            },
          ],
        },
      ],
    };

    const firstRes = await client.post<{
      syncedCount: number;
      results: Array<{
        orderId: string;
        status: string;
      }>;
    }>('/api/pos/orders/sync', payload, {
      token,
    });
    expect(firstRes.status).toBe(200);
    expect(firstRes.body.syncedCount).toBe(1);

    const secondRes = await client.post<{
      syncedCount: number;
      results: Array<{
        orderId: string;
        status: string;
      }>;
    }>('/api/pos/orders/sync', payload, {
      token,
    });
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.syncedCount).toBe(0);
    expect(secondRes.body.results[0]?.orderId).toBe(firstRes.body.results[0]?.orderId);
    expect(secondRes.body.results[0]?.status).toBe('DUPLICATE_SKIPPED');

    const oCols = OrderTable.cols;
    const dbQuery = sqlSelect(OrderTable)
      .select([
        oCols.id,
      ])
      .whereEq(oCols.idempotencyKey, clientOrderId)
      .compile();
    const dbRows = await pgPool.query(dbQuery.text, Array.from(dbQuery.params));
    expect(dbRows.rows).toHaveLength(1);
  });

  it('rejects offline sync batch containing menu items from another brand', async () => {
    const res = await client.post(
      '/api/pos/orders/sync',
      {
        orders: [
          {
            clientOrderId: `POS01-FOREIGN-${randomUUID().slice(0, 8)}`,
            posTerminalId: 'POS01',
            posReceiptNumber: 'R-9002',
            occurredAt: new Date().toISOString(),
            orderSource: 'POS',
            paymentMethod: 'CASH',
            items: [
              {
                catalogItemId: SEED_IDS.PIZZAIN_ITEM,
                quantity: 1,
              },
            ],
          },
        ],
      },
      {
        token,
      },
    );
    expect(res.status).toBe(403);
  });
});
