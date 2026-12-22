import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { BillingRefundRecordedEventHandler } from '@/billing/application/events/billing-refund-recorded-event-handler';
import { BillingSettlementRecordedEventHandler } from '@/billing/application/events/billing-settlement-recorded-event-handler';
import { MerchantLoyaltyOffsetAppliedEventHandler } from '@/billing/application/events/merchant-loyalty-offset-applied-event-handler';
import { MerchantSettlementCreatedEventHandler } from '@/billing/application/events/merchant-settlement-created-event-handler';
import { OrderSettlementFinancialsRequestedEventHandler } from '@/billing/application/events/order-settlement-financials-requested-event-handler';
import { FinancialLedgerAggregate } from '@/billing/domain/financial-ledger-aggregate';
import { InMemoryEventBus } from '@/core/application/event-bus';
import { DomainError, err } from '@/core/domain/result';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('billing.event-handlers — Idempotent Read-Model Projections & Settlement EventHandlers', () => {
  it('replays BillingSettlementRecorded, BillingRefundRecorded, and MerchantSettlementCreated deterministically on FinancialLedgerAggregate', () => {
    const ledger = FinancialLedgerAggregate.create(SEED_IDS.PIZZA_HUT_BRAND);
    const settled = ledger.recordOrderSettlement(
      {
        orderId: 'ord-replay-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        paymentMethod: 'ONLINE_GATEWAY',
        subtotal: new Decimal('30.00'),
        vat: new Decimal('6.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        commissionRatePercent: new Decimal('10.00'),
        commissionVat: new Decimal('0.60'),
        allowLoyaltyEarn: true,
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    );
    expect(settled.ok).toBe(true);

    const refunded = ledger.recordRefund(
      {
        orderId: 'ord-replay-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        orderGrossTotal: new Decimal('36.00'),
        refundAmount: new Decimal('6.00'),
        gatewayRefundReference: 'rf_replay_1',
        reason: 'Partial refund',
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    );
    expect(refunded.ok).toBe(true);

    const events = ledger.pullDomainEvents();
    const rehydrated = FinancialLedgerAggregate.empty(SEED_IDS.PIZZA_HUT_BRAND);
    rehydrated.loadFromHistory(events);

    expect(rehydrated.snapshot.merchantPayable).toBe('26.40');
    expect(rehydrated.snapshot.refundedByOrderId['ord-replay-1']).toBe('6.00');
  });

  it('rolls back ProcessedEvent claim when OrderSettlementFinancialsRequestedEventHandler fails so retries succeed', async () => {
    const claimed = new Set<string>();
    let shouldFail = true;

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
      execute: async (compiled) => {
        if (compiled.text.includes('DELETE FROM "ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          claimed.delete(claimId);
        }
        return 1;
      },
    });

    const handler = new OrderSettlementFinancialsRequestedEventHandler(uow, {
      execute: async () => {
        if (shouldFail) {
          return err(new DomainError('TRANSIENT_FAILURE', 'Temporary ledger conflict', 409));
        }
        return {
          ok: true as const,
          value: undefined,
        };
      },
    } as never);

    const event = {
      eventId: 'evt-retry-rollback-1',
      aggregateId: 'ord-retry-1',
      aggregateType: 'OrderAggregate',
      eventType: 'OrderSettlementFinancialsRequested',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-retry-1',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        paymentMethod: 'ONLINE_GATEWAY' as const,
        subtotal: '20.00',
        vat: '4.00',
        deliveryFee: '0.00',
        loyaltyDiscount: '0.00',
        allowLoyaltyEarn: true,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };

    await expect(handler.execute(event)).rejects.toMatchObject({
      code: 'TRANSIENT_FAILURE',
    });
    expect(claimed.size).toBe(0);

    shouldFail = false;
    await expect(handler.execute(event)).resolves.toBeUndefined();
    expect(claimed.size).toBe(1);
  });

  it('projects BillingSettlementRecorded and BillingRefundRecorded onto FinancialLedger once per consumerScopedEventId', async () => {
    const claimed = new Set<string>();
    let sqlWrites = 0;

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return null;
      },
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const settlementRecordedHandler = new BillingSettlementRecordedEventHandler(uow);
    const settlementEvent = {
      eventId: 'evt-bill-settle-1',
      aggregateId: SEED_IDS.PIZZA_HUT_BRAND,
      aggregateType: 'FinancialLedgerAggregate',
      eventType: 'BillingSettlementRecorded',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-101',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        paymentMethod: 'ONLINE_GATEWAY' as const,
        subtotal: '20.00',
        vat: '4.00',
        deliveryFee: '0.00',
        loyaltyDiscount: '0.00',
        commissionFee: '3.00',
        commissionVat: '0.60',
        grossTotal: '24.00',
        allowLoyaltyEarn: true,
        journalLines: [
          {
            accountCode: 'PLATFORM_GATEWAY_CLEARING',
            side: 'DEBIT' as const,
            amount: '24.00',
            description: 'Gateway clearing',
          },
          {
            accountCode: 'MERCHANT_PAYABLE',
            side: 'CREDIT' as const,
            amount: '20.40',
            description: 'Merchant payable',
          },
          {
            accountCode: 'PLATFORM_COMMISSION_REVENUE',
            side: 'CREDIT' as const,
            amount: '3.00',
            description: 'Commission',
          },
          {
            accountCode: 'OUTPUT_VAT_PAYABLE',
            side: 'CREDIT' as const,
            amount: '0.60',
            description: 'Commission VAT',
          },
        ],
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };

    await settlementRecordedHandler.execute(settlementEvent);
    await settlementRecordedHandler.execute(settlementEvent);
    expect(sqlWrites).toBe(4);

    const refundRecordedHandler = new BillingRefundRecordedEventHandler(uow);
    const refundEvent = {
      eventId: 'evt-bill-refund-1',
      aggregateId: SEED_IDS.PIZZA_HUT_BRAND,
      aggregateType: 'FinancialLedgerAggregate',
      eventType: 'BillingRefundRecorded',
      version: 2,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-101',
        branchId: SEED_IDS.CLIFTON_BRANCH,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        refundAmount: '10.00',
        gatewayRefundReference: 'rf_123',
        reason: 'Partial refund',
        journalLines: [
          {
            accountCode: 'MERCHANT_PAYABLE',
            side: 'DEBIT' as const,
            amount: '10.00',
            description: 'Refund debit',
          },
          {
            accountCode: 'PLATFORM_GATEWAY_CLEARING',
            side: 'CREDIT' as const,
            amount: '10.00',
            description: 'Gateway refund credit',
          },
        ],
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };

    await refundRecordedHandler.execute(refundEvent);
    await refundRecordedHandler.execute(refundEvent);
    expect(sqlWrites).toBe(6);
  });

  it('projects MerchantSettlementCreated once, binds FinancialLedger lines, and emits MerchantLoyaltyOffsetRequested post-commit', async () => {
    const claimed = new Set<string>();
    const emittedEvents: string[] = [];
    let sqlWrites = 0;

    const bus = new InMemoryEventBus();
    bus.subscribe('MerchantLoyaltyOffsetRequested', async () => {
      emittedEvents.push('MerchantLoyaltyOffsetRequested');
    });

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const claimId = String(compiled.params?.[0] ?? '');
          if (claimed.has(claimId)) return null;
          claimed.add(claimId);
          return {
            eventId: claimId,
          };
        }
        return {
          id: 'settle-55',
          grossOnlinePayable: '50.00',
          cashCommissionReceivable: '10.00',
        };
      },
      execute: async () => {
        sqlWrites += 1;
        return 1;
      },
    });

    const createdHandler = new MerchantSettlementCreatedEventHandler(uow, bus);
    const createdEvent = {
      eventId: 'evt-settle-created-1',
      aggregateId: SEED_IDS.PIZZA_HUT_BRAND,
      aggregateType: 'FinancialLedgerAggregate',
      eventType: 'MerchantSettlementCreated',
      version: 3,
      occurredAt: new Date(),
      payload: {
        settlementId: 'settle-55',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        periodStart: '2026-12-12T00:00:00.000Z',
        periodEnd: '2026-12-19T00:00:00.000Z',
        grossOnlinePayable: '50.00',
        cashCommissionReceivable: '10.00',
        loyaltyFeeOffset: '0.00',
        commissionVat: '0.00',
        netPayout: '40.00',
        status: 'PENDING_PAYOUT' as const,
        payoutReference: 'FPS-55',
        requestLoyaltyOffset: true,
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    };
    await createdHandler.execute(createdEvent);
    await createdHandler.execute(createdEvent);
    expect(sqlWrites).toBe(2);
    expect(emittedEvents).toEqual([
      'MerchantLoyaltyOffsetRequested',
    ]);
    const offsetHandler = new MerchantLoyaltyOffsetAppliedEventHandler(uow);
    const offsetEvent = {
      eventId: 'evt-loyalty-offset-1',
      aggregateId: 'settle-55',
      aggregateType: 'MerchantSettlement',
      eventType: 'MerchantLoyaltyOffsetApplied',
      version: 1,
      occurredAt: new Date(),
      payload: {
        settlementId: 'settle-55',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        offset: '4.00',
        markPaidReference: 'FPS-55',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };
    await offsetHandler.execute(offsetEvent);
    await offsetHandler.execute(offsetEvent);
    expect(sqlWrites).toBe(3);
  });
});
