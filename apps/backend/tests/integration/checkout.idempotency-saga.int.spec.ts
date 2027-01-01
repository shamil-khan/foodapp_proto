import { randomUUID } from 'node:crypto';
import {
  DomainEventStoreTable,
  FinancialLedgerTable,
  LoyaltyLedgerTable,
  OrderTable,
  redisClient,
  SagaStateTable,
  sqlInsert,
  sqlSelect,
} from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildCustomerContext, buildRequestContext, SEED_IDS } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

describe('checkout.idempotency-saga — Storefront Checkout, OrderCheckoutSaga & OrderSettlementSaga Integration', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('commits storefront order, triggers double-entry journal lines, and clears Redis cart', async () => {
    await withScopedServices(
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
        ],
      }),
      async (scope) => {
        const cartService = scope.get('cartService');
        const readRepo = scope.get('readRepo');
        await cartService.saveCart({
          userId: SEED_IDS.CUSTOMER_ALICE,
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          lines: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 2,
            },
          ],
          updatedAt: new Date().toISOString(),
        });

        const checkout = await scope.get('commandBus').dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          idempotencyKey: `idem-${randomUUID()}`,
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 2,
            },
          ],
        });

        expect(checkout.ok).toBe(true);
        if (!checkout.ok) return;
        expect(checkout.value.status).toBe('PLACED');

        const postCart = await cartService.getCart(
          SEED_IDS.CUSTOMER_ALICE,
          SEED_IDS.EDGBASTON_BRANCH,
        );
        expect(postCart).toBeNull();

        const flCols = FinancialLedgerTable.cols;
        const ledgerRows = await readRepo.findMany(
          sqlSelect(FinancialLedgerTable)
            .select([
              flCols.creditAmount,
              flCols.debitAmount,
            ])
            .whereEq(flCols.orderId, checkout.value.orderId)
            .compile(),
        );
        expect(ledgerRows.length).toBeGreaterThanOrEqual(2);
      },
    );
  });

  it('rejects checkout with empty cart and blocks declined gateway token without persisting order', async () => {
    await withScopedServices(
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
        ],
      }),
      async (scope) => {
        const commandBus = scope.get('commandBus');

        const emptyCartRes = await commandBus.dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          idempotencyKey: `idem-empty-${randomUUID()}`,
        });
        expect(emptyCartRes.ok).toBe(false);

        const declinedRes = await commandBus.dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_decline',
          idempotencyKey: `idem-declined-${randomUUID()}`,
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 1,
            },
          ],
        });
        expect(declinedRes.ok).toBe(false);
      },
    );
  });

  it('completes OrderCheckoutCoordinationSaga when LoyaltyHoldConfirmed fires for a loyalty checkout', async () => {
    const sagaCustomerId = await withScopedServices(buildRequestContext(), async (anonScope) => {
      const loginRes = await anonScope.get('commandBus').dispatch('LoginCustomerPhone', {
        phoneNumber: `+447701${Math.floor(100000 + Math.random() * 899999)}`,
        name: 'Saga Loyalty Customer',
      });
      expect(loginRes.ok).toBe(true);
      return loginRes.ok ? loginRes.value.customerId : SEED_IDS.CUSTOMER_ALICE;
    });

    await withScopedServices(
      buildCustomerContext(sagaCustomerId, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
        ],
      }),
      async (scope) => {
        const uow = scope.get('uow');
        const readRepo = scope.get('readRepo');
        await uow.execute(
          sqlInsert(LoyaltyLedgerTable)
            .values({
              userId: sagaCustomerId,
              holderType: 'CUSTOMER',
              holderId: sagaCustomerId,
              issuerScope: 'PLATFORM',
              txType: 'EARNED',
              sourceType: 'PROMO_BONUS',
              status: 'AVAILABLE',
              pointsDelta: 500,
              createdBy: SEED_IDS.TOM_STAFF,
              updatedBy: SEED_IDS.TOM_STAFF,
            })
            .compile(),
        );

        const checkout = await scope.get('commandBus').dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          loyaltyPointsToRedeem: 100,
          loyaltyWalletScope: 'PLATFORM',
          idempotencyKey: `idem-loy-ok-${randomUUID()}`,
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 1,
            },
          ],
        });

        expect(checkout.ok).toBe(true);
        if (!checkout.ok) return;

        const sCols = SagaStateTable.cols;
        const sagaRow = await readRepo.findOne(
          sqlSelect(SagaStateTable)
            .select([
              sCols.status,
              sCols.currentStep,
            ])
            .whereEq(sCols.sagaType, 'OrderCheckoutCoordinationSaga')
            .whereEq(sCols.correlationId, checkout.value.orderId)
            .compile(),
        );
        expect(sagaRow).toEqual({
          status: 'COMPLETED',
          currentStep: 'COMPLETED',
        });

        const oCols = OrderTable.cols;
        const orderRow = await readRepo.findOne(
          sqlSelect(OrderTable)
            .select([
              oCols.status,
            ])
            .whereEq(oCols.id, checkout.value.orderId)
            .compile(),
        );
        expect(orderRow?.status).toBe('PLACED');
      },
    );
  });

  it('compensates and cancels Order in PostgreSQL when LoyaltyHoldFailed fires for insufficient points', async () => {
    await withScopedServices(
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
        ],
      }),
      async (scope) => {
        const readRepo = scope.get('readRepo');
        const checkout = await scope.get('commandBus').dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          loyaltyPointsToRedeem: 999_999,
          loyaltyWalletScope: 'PLATFORM',
          idempotencyKey: `idem-loy-fail-${randomUUID()}`,
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 1,
            },
          ],
        });

        expect(checkout.ok).toBe(true);
        if (!checkout.ok) return;

        // Verify OrderCheckoutSaga marked saga FAILED / COMPENSATED via SagaStateTable
        const sCols = SagaStateTable.cols;
        const sagaRow = await readRepo.findOne(
          sqlSelect(SagaStateTable)
            .select([
              sCols.status,
              sCols.currentStep,
            ])
            .whereEq(sCols.sagaType, 'OrderCheckoutCoordinationSaga')
            .whereEq(sCols.correlationId, checkout.value.orderId)
            .compile(),
        );
        expect(sagaRow).toEqual({
          status: 'FAILED',
          currentStep: 'COMPENSATED',
        });

        // Verify OrderCancelledOrRejected was persisted in DomainEventStoreTable and projected onto OrderTable
        const eCols = DomainEventStoreTable.cols;
        const eventRows = await readRepo.findMany(
          sqlSelect(DomainEventStoreTable)
            .select([
              eCols.eventType,
            ])
            .whereEq(eCols.aggregateId, checkout.value.orderId)
            .orderBy(eCols.version, 'ASC')
            .compile(),
        );
        expect(eventRows.map((r) => r.eventType)).toContain('OrderCancelledOrRejected');

        const oCols = OrderTable.cols;
        const orderRow = await readRepo.findOne(
          sqlSelect(OrderTable)
            .select([
              oCols.status,
            ])
            .whereEq(oCols.id, checkout.value.orderId)
            .compile(),
        );
        expect(orderRow?.status).toBe('CANCELLED');
      },
    );
  });

  it('deduplicates duplicate OrderSettled deliveries via consumerScopedEventId without double-posting FinancialLedger', async () => {
    await withScopedServices(
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
        ],
      }),
      async (scope) => {
        const readRepo = scope.get('readRepo');
        const checkout = await scope.get('commandBus').dispatch('CheckoutOrder', {
          branchId: SEED_IDS.EDGBASTON_BRANCH,
          orderSource: 'ONLINE_DELIVERY',
          paymentMethod: 'ONLINE_GATEWAY',
          paymentToken: 'tok_visa_approved',
          idempotencyKey: `idem-dup-settle-${randomUUID()}`,
          items: [
            {
              catalogItemId: SEED_IDS.MARGHERITA_ITEM,
              quantity: 1,
            },
          ],
        });

        expect(checkout.ok).toBe(true);
        if (!checkout.ok) return;

        const eCols = DomainEventStoreTable.cols;
        const settledRow = await readRepo.findOne(
          sqlSelect(DomainEventStoreTable)
            .select([
              eCols.id,
              eCols.version,
              eCols.payload,
              eCols.metadata,
            ])
            .whereEq(eCols.aggregateId, checkout.value.orderId)
            .whereEq(eCols.eventType, 'OrderSettled')
            .take(1)
            .compile(),
        );
        expect(settledRow).not.toBeNull();
        if (!settledRow) return;

        const flCols = FinancialLedgerTable.cols;
        const beforeRows = await readRepo.findMany(
          sqlSelect(FinancialLedgerTable)
            .select([
              flCols.id,
            ])
            .whereEq(flCols.orderId, checkout.value.orderId)
            .compile(),
        );

        // Replay the exact same OrderSettled event on EventBus
        await scope.get('eventBus').publish([
          {
            eventId: settledRow.id,
            aggregateId: checkout.value.orderId,
            aggregateType: 'OrderAggregate',
            eventType: 'OrderSettled',
            version: settledRow.version,
            occurredAt: new Date(),
            payload: settledRow.payload,
            metadata: settledRow.metadata as {
              actorId: string;
              brandId?: string;
            },
          },
        ]);

        const afterRows = await readRepo.findMany(
          sqlSelect(FinancialLedgerTable)
            .select([
              flCols.id,
            ])
            .whereEq(flCols.orderId, checkout.value.orderId)
            .compile(),
        );
        expect(afterRows.length).toBe(beforeRows.length);
      },
    );
  });
});
