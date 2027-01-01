import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildCustomerContext, buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

describe('mobile.sse-reconnect — Mobile SSE Stream & Last-Event-ID Replay', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('replays missed status events in strict sequence order when reconnecting with Last-Event-ID', async () => {
    const orderId = await withScopedServices(
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
        ],
      }),
      async (customerScope) => {
        const checkout = await customerScope.get('commandBus').dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 1,
            },
          ],
        });
        expect(checkout.ok).toBe(true);
        return checkout.ok ? checkout.value.orderId : '';
      },
    );

    if (!orderId) return;

    const edgbastonCtx = buildPosStaffContext({
      branchId: SEED_IDS.EDGBASTON_BRANCH,
    });

    await withScopedServices(edgbastonCtx, async (branchScope) => {
      const branchBus = branchScope.get('commandBus');
      for (const toStatus of [
        'ACCEPTED',
        'PREPARING',
        'READY_FOR_PICKUP',
        'OUT_FOR_DELIVERY',
      ] as const) {
        const tr = await branchBus.dispatch('TransitionOrderStatus', {
          orderId,
          toStatus,
        });
        expect(tr.ok).toBe(true);
      }

      const queryBus = branchScope.get('queryBus');
      const allEvents = await queryBus.ask('GetOrderEventsSince', {
        orderId,
        afterVersion: 0,
      });
      expect(allEvents.length).toBeGreaterThanOrEqual(8);

      const missed = await queryBus.ask('GetOrderEventsSince', {
        orderId,
        afterVersion: 5,
      });
      expect(missed.length).toBe(allEvents.length - 5);
      expect(missed[0]?.version).toBe(6);

      const latestVersion = allEvents[allEvents.length - 1]?.version ?? 99;
      const emptyReplay = await queryBus.ask('GetOrderEventsSince', {
        orderId,
        afterVersion: latestVersion,
      });
      expect(emptyReplay).toHaveLength(0);
    });
  });
});
