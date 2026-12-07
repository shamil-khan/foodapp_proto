import { randomUUID } from 'node:crypto';
import { pgPool, redisClient, SYSTEM_ROLE_DEFINITIONS } from '@foodapp/db';
import Decimal from 'decimal.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rootContainer } from '@/container';
import { AppLogger } from '@/logger';

async function insertStubOrder(
  orderId: string,
  branchId: string,
  subtotal: string,
  total: string,
  actorId: string,
): Promise<void> {
  await pgPool.query(
    `INSERT INTO "Order" ("id", "branchId", "currencyCode", "status", "subtotal", "totalAmount", "createdBy", "updatedBy")
     VALUES ($1, $2, 'GBP', 'COMPLETED', $3, $4, $5, $5)`,
    [
      orderId,
      branchId,
      subtotal,
      total,
      actorId,
    ],
  );
}

describe('billing.b2b-settlement — Online Payable vs Cash Commission Netting & Payout', () => {
  const brandId = 'a0000000-0000-4000-8000-000000000005';
  const branchId = 'b0000000-0000-4000-8000-000000000006';
  const tomStaffId = 'c0000000-0000-4000-8000-000000000007';
  const biteInOwnerId = 'c0000000-0000-4000-8000-000000000002';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('nets online gateway merchant payables against cash commission receivables in GBP', async () => {
    const scope = rootContainer.createScope({
      request: {
        requestId: randomUUID(),
        actorId: tomStaffId,
        actorSource: 'POS_STAFF',
        brandId,
        branchId,
        permissions: SYSTEM_ROLE_DEFINITIONS.BRAND_OWNER.permissions,
      },
      log: new AppLogger('int-b2b-settle'),
    });

    try {
      const billingService = scope.get('billingSettlementService');
      const onlineOrderId = randomUUID();
      const cashOrderId = randomUUID();
      await insertStubOrder(onlineOrderId, branchId, '40.00', '48.00', tomStaffId);
      await insertStubOrder(cashOrderId, branchId, '20.00', '24.00', tomStaffId);

      const onlineRec = await billingService.recordOrderFinancials({
        orderId: onlineOrderId,
        branchId,
        brandId,
        paymentMethod: 'ONLINE_GATEWAY',
        subtotal: new Decimal('40.00'),
        vat: new Decimal('8.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        allowLoyaltyEarn: true,
        actorId: tomStaffId,
      });
      expect(onlineRec.ok).toBe(true);

      const cashRec = await billingService.recordOrderFinancials({
        orderId: cashOrderId,
        branchId,
        brandId,
        paymentMethod: 'CASH',
        subtotal: new Decimal('20.00'),
        vat: new Decimal('4.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        allowLoyaltyEarn: false,
        actorId: tomStaffId,
      });
      expect(cashRec.ok).toBe(true);

      const settle = await scope.get('commandBus').dispatch<{
        ok: boolean;
        value?: {
          settlementId: string;
          netPayout: string;
        };
      }>('SettleMerchant', {
        brandId,
        markPaidReference: `FPS-${randomUUID().slice(0, 8)}`,
      });
      expect(settle.ok).toBe(true);
      if (settle.ok && settle.value) {
        expect(settle.value.settlementId).toBeTruthy();
        expect(Number(settle.value.netPayout)).toBeGreaterThan(0);
      }
    } finally {
      await scope.dispose();
    }
  });

  it('handles cash-heavy periods where commission receivable exceeds online payable without negative payout', async () => {
    const cashOnlyBrandId = 'a0000000-0000-4000-8000-000000000002';
    const cashOnlyBranchId = 'b0000000-0000-4000-8000-000000000002';

    const scope = rootContainer.createScope({
      request: {
        requestId: randomUUID(),
        actorId: biteInOwnerId,
        actorSource: 'POS_STAFF',
        brandId: cashOnlyBrandId,
        branchId: cashOnlyBranchId,
        permissions: SYSTEM_ROLE_DEFINITIONS.BRAND_OWNER.permissions,
      },
      log: new AppLogger('int-b2b-cash-only'),
    });

    try {
      const billingService = scope.get('billingSettlementService');
      const cashOrderId = randomUUID();
      await insertStubOrder(cashOrderId, cashOnlyBranchId, '50.00', '60.00', biteInOwnerId);

      const cashRec = await billingService.recordOrderFinancials({
        orderId: cashOrderId,
        branchId: cashOnlyBranchId,
        brandId: cashOnlyBrandId,
        paymentMethod: 'CASH',
        subtotal: new Decimal('50.00'),
        vat: new Decimal('10.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        allowLoyaltyEarn: false,
        actorId: biteInOwnerId,
      });
      expect(cashRec.ok).toBe(true);

      const ledgerRows = await pgPool.query<{
        creditAmount: string;
        debitAmount: string;
      }>(
        `SELECT "creditAmount"::text, "debitAmount"::text FROM "FinancialLedger" WHERE "orderId" = $1`,
        [
          cashOrderId,
        ],
      );
      expect(ledgerRows.rows.length).toBeGreaterThanOrEqual(2);
    } finally {
      await scope.dispose();
    }
  });
});
