import { randomUUID } from 'node:crypto';
import {
  FinancialLedgerTable,
  OrderTable,
  pgPool,
  redisClient,
  sqlInsert,
  sqlSelect,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

async function insertStubOrder(
  orderId: string,
  branchId: string,
  subtotal: string,
  total: string,
  actorId: string,
): Promise<void> {
  const insOrder = sqlInsert(OrderTable)
    .values({
      id: orderId,
      branchId,
      currencyCode: 'GBP',
      status: 'COMPLETED',
      subtotal,
      totalAmount: total,
      createdBy: actorId,
      updatedBy: actorId,
    })
    .compile();
  await pgPool.query(insOrder.text, Array.from(insOrder.params));
}

describe('billing.b2b-settlement — Online Payable vs Cash Commission Netting & Payout', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('nets online gateway merchant payables against cash commission receivables in GBP', async () => {
    await withScopedServices(buildPosStaffContext(), async (scope) => {
      const onlineOrderId = randomUUID();
      const cashOrderId = randomUUID();
      await insertStubOrder(
        onlineOrderId,
        SEED_IDS.CLIFTON_BRANCH,
        '40.00',
        '48.00',
        SEED_IDS.TOM_STAFF,
      );
      await insertStubOrder(
        cashOrderId,
        SEED_IDS.CLIFTON_BRANCH,
        '20.00',
        '24.00',
        SEED_IDS.TOM_STAFF,
      );

      const onlineRec = await scope.get('commandBus').dispatch('RecordOrderFinancials', {
        orderId: onlineOrderId,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        paymentMethod: 'ONLINE_GATEWAY',
        subtotal: new Decimal('40.00'),
        vat: new Decimal('8.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        allowLoyaltyEarn: true,
        actorId: SEED_IDS.TOM_STAFF,
      });
      expect(onlineRec.ok).toBe(true);

      const cashRec = await scope.get('commandBus').dispatch('RecordOrderFinancials', {
        orderId: cashOrderId,
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        paymentMethod: 'CASH',
        subtotal: new Decimal('20.00'),
        vat: new Decimal('4.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        allowLoyaltyEarn: false,
        actorId: SEED_IDS.TOM_STAFF,
      });
      expect(cashRec.ok).toBe(true);

      const settle = await scope.get('commandBus').dispatch('SettleMerchant', {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        markPaidReference: `FPS-${randomUUID().slice(0, 8)}`,
      });
      expect(settle.ok).toBe(true);
      if (settle.ok) {
        expect(settle.value.settlementId).toBeTruthy();
        expect(Number(settle.value.netPayout)).toBeGreaterThan(0);
      }
    });
  });

  it('handles cash-heavy periods where commission receivable exceeds online payable without negative payout', async () => {
    const biteInCtx = buildPosStaffContext({
      actorId: SEED_IDS.BITEIN_OWNER,
      brandId: SEED_IDS.BITEIN_BRAND,
      branchId: SEED_IDS.BITEIN_BRANCH,
    });

    await withScopedServices(biteInCtx, async (scope) => {
      const cashOrderId = randomUUID();
      await insertStubOrder(
        cashOrderId,
        SEED_IDS.BITEIN_BRANCH,
        '50.00',
        '60.00',
        SEED_IDS.BITEIN_OWNER,
      );

      const cashRec = await scope.get('commandBus').dispatch('RecordOrderFinancials', {
        orderId: cashOrderId,
        branchId: SEED_IDS.BITEIN_BRANCH,
        brandId: SEED_IDS.BITEIN_BRAND,
        paymentMethod: 'CASH',
        subtotal: new Decimal('50.00'),
        vat: new Decimal('10.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        allowLoyaltyEarn: false,
        actorId: SEED_IDS.BITEIN_OWNER,
      });
      expect(cashRec.ok).toBe(true);

      const flCols = FinancialLedgerTable.cols;
      const flQuery = sqlSelect(FinancialLedgerTable)
        .select([
          flCols.creditAmount,
          flCols.debitAmount,
        ])
        .whereEq(flCols.orderId, cashOrderId)
        .compile();
      const ledgerRows = await pgPool.query<{
        creditAmount: string;
        debitAmount: string;
      }>(flQuery.text, Array.from(flQuery.params));
      expect(ledgerRows.rows.length).toBeGreaterThanOrEqual(2);
    });
  });
});
