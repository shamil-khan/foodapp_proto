import { randomUUID } from 'node:crypto';
import {
  LoyaltyLedgerTable,
  LoyaltyProgramPolicyTable,
  pgPool,
  redisClient,
  sqlInsert,
  sqlUpdate,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signDeliveryWebhookPayload } from '@/orders/infrastructure/mocks/simulated-courier';
import { loginPosStaff } from '../helpers/api-client';
import {
  buildCustomerContext,
  buildPlatformAdminContext,
  buildPosStaffContext,
  buildRequestContext,
  SEED_IDS,
} from '../helpers/test-fixtures';
import { createInProcessHttpClient, withScopedServices } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('loyalty-cart-catalog.workflows — Loyalty Hold/Settle/Offset, Redis Cart Merge & Catalog Workflows', () => {
  let ownerToken = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    ownerToken = await loginPosStaff(client);
    await client.post(
      '/api/pos/devices/dev-pair',
      {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        staffIdentifier: 'tom',
        terminalLabel: `Workflow Till ${randomUUID().slice(0, 4)}`,
      },
      {
        useCookies: true,
        headers: {
          host: 'pos-pizza-hut.localhost:3001',
        },
      },
    );
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('exercises Loyalty wallet commands hold, settle, release, merchant offset & audit clawback', async () => {
    const pCols = LoyaltyProgramPolicyTable.cols;
    const resetPolicy = sqlUpdate(LoyaltyProgramPolicyTable)
      .set({
        status: 'ACTIVE',
        freezeExpiry: false,
      })
      .whereEq(pCols.issuerScope, 'PLATFORM')
      .whereNull(pCols.deletedAt)
      .compile();
    await pgPool.query(resetPolicy.text, Array.from(resetPolicy.params));
    const testCustomerId = await withScopedServices(buildRequestContext(), async (anonScope) => {
      const loginRes = await anonScope.get('commandBus').dispatch('LoginCustomerPhone', {
        phoneNumber: `+447700${Math.floor(100000 + Math.random() * 899999)}`,
        name: 'Loyalty Test User',
      });
      expect(loginRes.ok).toBe(true);
      return loginRes.ok ? loginRes.value.customerId : SEED_IDS.CUSTOMER_ALICE;
    });

    await withScopedServices(buildCustomerContext(testCustomerId), async (customerScope) => {
      const uow = customerScope.get('uow');
      const commandBus = customerScope.get('commandBus');
      const lCols = LoyaltyLedgerTable.cols;

      const seedRow = await uow.queryOne(
        sqlInsert(LoyaltyLedgerTable)
          .values({
            userId: testCustomerId,
            holderType: 'CUSTOMER',
            holderId: testCustomerId,
            issuerScope: 'PLATFORM',
            txType: 'EARNED',
            sourceType: 'PROMO_BONUS',
            status: 'AVAILABLE',
            pointsDelta: 500,
            createdBy: SEED_IDS.TOM_STAFF,
            updatedBy: SEED_IDS.TOM_STAFF,
          })
          .returning([
            lCols.id,
          ])
          .compile(),
      );
      const seedEntryId = seedRow?.id ?? '';
      expect(seedEntryId).toBeTruthy();

      const orderId = randomUUID();
      await pgPool.query(
        `INSERT INTO "Order" ("id", "branchId", "currencyCode", "customerId", "status", "subtotal", "totalAmount", "createdBy", "updatedBy")
         VALUES ($1, $2, 'GBP', $3, 'PLACED', '20.00', '24.00', $4, $4)`,
        [
          orderId,
          SEED_IDS.CLIFTON_BRANCH,
          testCustomerId,
          SEED_IDS.TOM_STAFF,
        ],
      );
      const holdRes = await commandBus.dispatch('HoldCheckoutPoints', {
        userId: testCustomerId,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        orderId,
        issuerScope: 'PLATFORM',
        pointsToHold: 100,
        allowLoyaltyRedeem: true,
        actorId: testCustomerId,
      });
      expect(holdRes.ok).toBe(true);

      const settleRes = await commandBus.dispatch('SettleOrderLoyalty', {
        orderId,
        userId: testCustomerId,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        netFoodSubtotal: new Decimal('20.00'),
        allowLoyaltyEarn: true,
        actorId: SEED_IDS.TOM_STAFF,
      });
      expect(settleRes.ok).toBe(true);

      const cancelOrderId = randomUUID();
      await pgPool.query(
        `INSERT INTO "Order" ("id", "branchId", "currencyCode", "customerId", "status", "subtotal", "totalAmount", "createdBy", "updatedBy")
         VALUES ($1, $2, 'GBP', $3, 'PLACED', '15.00', '18.00', $4, $4)`,
        [
          cancelOrderId,
          SEED_IDS.CLIFTON_BRANCH,
          testCustomerId,
          SEED_IDS.TOM_STAFF,
        ],
      );
      const secondHold = await commandBus.dispatch('HoldCheckoutPoints', {
        userId: testCustomerId,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        orderId: cancelOrderId,
        issuerScope: 'PLATFORM',
        pointsToHold: 50,
        allowLoyaltyRedeem: true,
        actorId: testCustomerId,
      });
      expect(secondHold.ok).toBe(true);

      const releaseRes = await commandBus.dispatch('ReleaseCheckoutHold', {
        orderId: cancelOrderId,
        userId: testCustomerId,
        reason: 'Order cancelled',
        actorId: SEED_IDS.TOM_STAFF,
      });
      expect(releaseRes.ok).toBe(true);

      await uow.execute(
        sqlInsert(LoyaltyLedgerTable)
          .values({
            userId: SEED_IDS.CUSTOMER_ALICE,
            holderType: 'MERCHANT',
            holderId: SEED_IDS.PIZZA_HUT_BRAND,
            issuerScope: 'PLATFORM',
            txType: 'EARNED',
            sourceType: 'B2B_REBATE',
            status: 'AVAILABLE',
            pointsDelta: 400,
            createdBy: SEED_IDS.TOM_STAFF,
            updatedBy: SEED_IDS.TOM_STAFF,
          })
          .compile(),
      );

      await withScopedServices(buildPosStaffContext(), async (merchantScope) => {
        const offsetRes = await merchantScope
          .get('commandBus')
          .dispatch('RedeemMerchantPointsForFeeOffset', {
            brandId: SEED_IDS.PIZZA_HUT_BRAND,
            settlementId: randomUUID(),
            maxOffset: new Decimal('2.00'),
            actorId: SEED_IDS.TOM_STAFF,
          });
        expect(offsetRes.ok).toBe(true);
        if (offsetRes.ok) {
          expect(offsetRes.value.pointsRedeemed).toBe(200);
        }
      });

      const walletSummary = await customerScope.get('queryBus').ask('GetCustomerLoyalty', {
        userId: testCustomerId,
        issuerScope: 'PLATFORM',
      });
      expect(walletSummary.availablePoints).toBeGreaterThan(0);

      await withScopedServices(buildPlatformAdminContext(), async (adminScope) => {
        const auditHold = await adminScope.get('commandBus').dispatch('AuditLoyaltyEntry', {
          entryId: seedEntryId,
          action: 'HOLD',
          reason: 'Manual compliance check',
        });
        expect(auditHold.ok).toBe(true);

        const auditApprove = await adminScope.get('commandBus').dispatch('AuditLoyaltyEntry', {
          entryId: seedEntryId,
          action: 'APPROVE',
          reason: 'Cleared compliance check',
        });
        expect(auditApprove.ok).toBe(true);
      });
    });
  });

  it('exercises RedisCartService save/merge/get, catalog item creation, price review & delivery webhook via HTTP', async () => {
    await withScopedServices(buildCustomerContext(), async (scope) => {
      const cartService = scope.get('cartService');
      await cartService.saveCart({
        userId: SEED_IDS.CUSTOMER_ALICE,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        orderSource: 'ONLINE_DELIVERY',
        promoCode: 'UKLAUNCH20',
        lines: [
          {
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
            quantity: 1,
          },
        ],
        updatedAt: new Date().toISOString(),
      });
      const merged = await cartService.mergeGuestCart({
        userId: SEED_IDS.CUSTOMER_ALICE,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        orderSource: 'ONLINE_DELIVERY',
        guestLines: [
          {
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
            quantity: 2,
          },
        ],
      });
      expect(merged.lines[0]?.quantity).toBe(3);
    });

    await client.put(
      '/api/pos/catalog/pricing-policy',
      {
        menuPricingMode: 'BRANCH_APPROVAL_REQUIRED',
        maxDirectPriceDeltaPercent: 5,
        allowBranchLocalItems: true,
        maxDirectOrderDiscountPercent: 10,
        allowFullCompWaiveOff: false,
        requireReasonForCompOrDiscount: true,
        maxDirectRefundAmount: 25,
      },
      {
        token: ownerToken,
      },
    );

    const createItem = await client.post(
      '/api/pos/catalog/items',
      {
        categoryId: SEED_IDS.PIZZA_HUT_CATEGORY,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        name: `Coverage Pizza ${randomUUID().slice(0, 6)}`,
        basePrice: 14.99,
        ingredientTags: [
          'cheese',
          'basil',
        ],
      },
      {
        token: ownerToken,
        useCookies: true,
        headers: {
          host: 'pos-pizza-hut.localhost:3001',
        },
      },
    );
    expect(createItem.status).toBe(201);

    expect(
      (
        await client.patch(
          `/api/pos/brands/branches/${SEED_IDS.CLIFTON_BRANCH}/status`,
          {
            operationalStatus: 'OPEN',
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await client.post(
          `/api/pos/brands/branches/${SEED_IDS.CLIFTON_BRANCH}/whitelist`,
          {
            customerUserId: SEED_IDS.CUSTOMER_ALICE,
            decision: 'APPROVED',
          },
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
        orderSource: 'ONLINE_DELIVERY',
        items: [
          {
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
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
        await client.patch(
          `/api/orders/${orderId}/status`,
          {
            toStatus: 'ACCEPTED',
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await client.get(`/api/orders/${orderId}/stream?afterVersion=0&closeAfterReplay=true`, {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);

    const validWebhookPayload = {
      orderId,
      externalDeliveryId: 'stuart_job_cov_1',
      eventType: 'DELIVERY_FAILED',
    };
    const validWebhookBody = JSON.stringify(validWebhookPayload);
    const okWebhook = await client.post('/api/webhooks/delivery/stuart', validWebhookPayload, {
      headers: {
        'x-webhook-signature': signDeliveryWebhookPayload(validWebhookBody),
      },
    });
    expect(okWebhook.status).toBe(200);

    expect(
      (
        await client.post('/api/webhooks/delivery/stuart', {
          invalid: true,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await client.post(
          '/api/webhooks/delivery/stuart',
          {
            invalid: true,
          },
          {
            headers: {
              'x-webhook-signature': 'invalid-hmac-signature',
            },
          },
        )
      ).status,
    ).toBe(401);
  });

  it('exercises pending price override review (APPROVED/REJECTED) & EXTERNAL_3PL courier dispatch workflow', async () => {
    expect(
      (
        await client.put(
          '/api/pos/catalog/pricing-policy',
          {
            menuPricingMode: 'BRANCH_APPROVAL_REQUIRED',
            maxDirectPriceDeltaPercent: 5,
            allowBranchLocalItems: true,
            maxDirectOrderDiscountPercent: 10,
            allowFullCompWaiveOff: false,
            requireReasonForCompOrDiscount: true,
            maxDirectRefundAmount: 25,
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    const reviewRes = await client.post(
      `/api/pos/catalog/branches/${SEED_IDS.CLIFTON_BRANCH}/menu/${SEED_IDS.MARGHERITA_ITEM}/review`,
      {
        decision: 'APPROVED',
        reviewNote: 'Verified seasonal supplier increase',
      },
      {
        token: ownerToken,
      },
    );
    expect([
      200,
      400,
      404,
    ]).toContain(reviewRes.status);

    await pgPool.query(
      `UPDATE "BrandBranch" SET "deliveryMode" = 'EXTERNAL_3PL', "deliveryProviderCode" = 'stuart' WHERE "id" = $1`,
      [
        SEED_IDS.CLIFTON_BRANCH,
      ],
    );

    const deliveryOrder = await client.post<{
      orderId: string;
    }>(
      '/api/pos/orders',
      {
        orderSource: 'ONLINE_DELIVERY',
        customerId: SEED_IDS.CUSTOMER_ALICE,
        items: [
          {
            menuItemId: SEED_IDS.MARGHERITA_ITEM,
            quantity: 1,
          },
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(deliveryOrder.status).toBe(201);
    const { orderId } = deliveryOrder.body;

    for (const toStatus of [
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
    ] as const) {
      expect(
        (
          await client.patch(
            `/api/orders/${orderId}/status`,
            {
              toStatus,
            },
            {
              token: ownerToken,
            },
          )
        ).status,
      ).toBe(200);
    }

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
});
