import { randomUUID } from 'node:crypto';
import { OrderTable, pgPool, redisClient, sqlSelect } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signDeliveryWebhookPayload } from '@/orders/infrastructure/mocks/simulated-courier';
import { buildCustomerContext, buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

describe('delivery.3pl-webhooks — Inbound Courier Webhook & Payload Snapshot Audit', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('normalizes signed courier delivery webhook into COMPLETED status and rejects unsigned/invalid transitions', async () => {
    const burgerLabCtx = buildPosStaffContext({
      actorId: SEED_IDS.BURGERLAB_OWNER,
      brandId: SEED_IDS.BURGERLAB_BRAND,
      branchId: SEED_IDS.BURGERLAB_BRANCH,
    });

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
          branchId: SEED_IDS.BURGERLAB_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          items: [
            {
              catalogItemId: SEED_IDS.BURGERLAB_ITEM,
              quantity: 1,
            },
          ],
        });
        expect(checkout.ok).toBe(true);
        return checkout.ok ? checkout.value.orderId : '';
      },
    );

    if (!orderId) return;

    await withScopedServices(burgerLabCtx, async (branchScope) => {
      const branchBus = branchScope.get('commandBus');

      const illegalJump = await branchBus.dispatch('TransitionOrderStatus', {
        orderId,
        toStatus: 'COMPLETED',
      });
      expect(illegalJump.ok).toBe(false);

      for (const toStatus of [
        'ACCEPTED',
        'PREPARING',
        'PACKING',
        'READY_FOR_PICKUP',
        'OUT_FOR_DELIVERY',
      ] as const) {
        const tr = await branchBus.dispatch('TransitionOrderStatus', {
          orderId,
          toStatus,
        });
        expect(tr.ok).toBe(true);
      }

      const externalDeliveryId = `stuart_job_${randomUUID().slice(0, 10)}`;
      const webhookBody = {
        orderId,
        externalDeliveryId,
        eventType: 'DELIVERED',
        courierName: 'Stuart Courier',
      };
      const rawBody = JSON.stringify(webhookBody);

      const unsigned = await branchScope.get('deliveryProvider').parseWebhook({}, rawBody);
      expect(unsigned).toBeNull();

      const parsed = await branchScope.get('deliveryProvider').parseWebhook(
        {
          'x-webhook-signature': signDeliveryWebhookPayload(rawBody),
        },
        rawBody,
      );
      expect(parsed?.mappedOrderStatus).toBe('COMPLETED');

      const finalTr = await branchBus.dispatch('TransitionOrderStatus', {
        orderId,
        toStatus: 'COMPLETED',
        reason: 'Courier stuart: DELIVERED',
        deliveryProviderCode: 'stuart',
        externalDeliveryId,
        providerPayloadSnapshot: webhookBody,
      });
      expect(finalTr.ok).toBe(true);

      const oCols = OrderTable.cols;
      const statusQuery = sqlSelect(OrderTable)
        .select([
          oCols.status,
          oCols.deliveryProviderCode,
        ])
        .whereEq(oCols.id, orderId)
        .compile();
      const statusRow = await pgPool.query<{
        status: string;
        deliveryProviderCode: string | null;
      }>(statusQuery.text, Array.from(statusQuery.params));
      expect(statusRow.rows[0]?.status).toBe('COMPLETED');
      expect(statusRow.rows[0]?.deliveryProviderCode).toBe('stuart');
    });
  });
});
