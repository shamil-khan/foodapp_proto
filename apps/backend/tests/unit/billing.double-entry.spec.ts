import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { OrderSettlementFinancialsRequestedEventHandler } from '@/billing/application/events/order-settlement-financials-requested-event-handler';
import { RefundOrderCommandHandler } from '@/billing/application/refunds/refund-order-command-handler';
import { RecordOrderFinancialsCommandHandler } from '@/billing/application/settlement/record-order-financials-command-handler';
import { SettleMerchantCommandHandler } from '@/billing/application/settlement/settle-merchant-command-handler';
import type { BillingSettlementRecordedPayload } from '@/billing/domain/billing-events';
import { FinancialLedgerAggregate } from '@/billing/domain/financial-ledger-aggregate';
import { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import { DeterministicMockGateway } from '@/billing/infrastructure/mocks/deterministic-mock-gateway';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import { AuthorizationPolicy } from '@/core/application/authorization';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { InMemoryEventBus } from '@/core/application/event-bus';
import { money } from '@/core/domain/money';
import { PgDomainEventCommitter } from '@/core/infrastructure/pg-domain-event-committer';
import { PgEventStore } from '@/core/infrastructure/pg-event-store';
import { ReadRepository } from '@/core/infrastructure/read-repository';
import { createFakeRedis } from '../fakes/fake-redis';
import { createFakeUnitOfWork } from '../helpers/fake-uow';

describe('billing.double-entry — Balanced Debits/Credits & UK Commission VAT', () => {
  it('maintains SUM(debit) === SUM(credit) for ONLINE_GATEWAY with loyalty discount subsidy', () => {
    const ledger = FinancialLedgerAggregate.create('brand-uk-1');
    const res = ledger.recordOrderSettlement(
      {
        orderId: 'ord-uk-100',
        branchId: 'branch-uk-1',
        brandId: 'brand-uk-1',
        customerId: 'cust-uk-1',
        paymentMethod: 'ONLINE_GATEWAY',
        subtotal: new Decimal('30.00'),
        vat: new Decimal('6.00'),
        deliveryFee: new Decimal('2.50'),
        loyaltyDiscount: new Decimal('3.00'),
        commissionRatePercent: new Decimal('15.00'),
        commissionVat: new Decimal('0.90'),
        allowLoyaltyEarn: true,
      },
      {
        actorId: 'system',
        brandId: 'brand-uk-1',
      },
    );

    expect(res.ok).toBe(true);
    const events = ledger.pullDomainEvents();
    expect(events).toHaveLength(1);

    const payload = events[0]?.payload as BillingSettlementRecordedPayload;
    let totalDebit = money(0);
    let totalCredit = money(0);
    for (const line of payload.journalLines) {
      if (line.side === 'DEBIT') totalDebit = totalDebit.plus(line.amount);
      if (line.side === 'CREDIT') totalCredit = totalCredit.plus(line.amount);
    }

    expect(totalDebit.toFixed(2)).toBe(totalCredit.toFixed(2));
    expect(ledger.snapshot.merchantPayable).toBe('33.10');
  });

  it('posts balanced CASH_COMMISSION_RECEIVABLE entries on CASH orders', () => {
    const ledger = FinancialLedgerAggregate.create('brand-uk-2');
    const res = ledger.recordOrderSettlement(
      {
        orderId: 'ord-uk-200',
        branchId: 'branch-uk-2',
        brandId: 'brand-uk-2',
        paymentMethod: 'CASH',
        subtotal: new Decimal('20.00'),
        vat: new Decimal('4.00'),
        deliveryFee: new Decimal('0.00'),
        loyaltyDiscount: new Decimal('0.00'),
        commissionRatePercent: new Decimal('12.50'),
        commissionVat: new Decimal('0.50'),
        allowLoyaltyEarn: false,
      },
      {
        actorId: 'system',
        brandId: 'brand-uk-2',
      },
    );

    expect(res.ok).toBe(true);
    const events = ledger.pullDomainEvents();
    const payload = events[0]?.payload as BillingSettlementRecordedPayload;
    let totalDebit = money(0);
    let totalCredit = money(0);
    for (const line of payload.journalLines) {
      if (line.side === 'DEBIT') totalDebit = totalDebit.plus(line.amount);
      if (line.side === 'CREDIT') totalCredit = totalCredit.plus(line.amount);
    }

    expect(totalDebit.toFixed(2)).toBe(totalCredit.toFixed(2));
    expect(ledger.snapshot.cashCommissionReceivable).toBe('3.00');
  });
});

describe('RefundOrderCommandHandler & SettleMerchantCommandHandler — Brand Scope, Replay & Cumulative Refund Guards', () => {
  it('resolves brandId from BrandBranch when request.brandId is absent', async () => {
    let committedLedgerId = '';
    const fakeUow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"Order"')) {
          return {
            id: 'order-1',
            branchId: 'branch-1',
            totalAmount: '25.00',
            idempotencyKey: 'uk_gw_1',
          };
        }
        if (compiled.text.includes('"BrandBranch"')) {
          return {
            brandId: 'brand-resolved-999',
          };
        }
        return null;
      },
      queryMany: async () => [],
    });

    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => null,
    };
    const fakeCommitter: DomainEventCommitter = {
      commit: async (agg) => {
        committedLedgerId = agg.id;
      },
    };

    const req = {
      requestId: 'req-ref-1',
      actorId: 'staff-1',
      actorSource: 'POS_STAFF' as const,
      branchId: 'branch-1',
      permissions: [
        'orders:refund:create' as const,
      ],
    };

    const handler = new RefundOrderCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      new BillingLookupAdapter(new ReadRepository(fakeUow)),
      new DeterministicMockGateway(),
      createFakeRedis() as never,
      new AuthorizationPolicy(req),
      req,
    );

    const res = await handler.execute({
      orderId: 'order-1',
      amount: '10.00',
      reason: 'Customer cold food refund',
    });

    expect(res.ok).toBe(true);
    expect(committedLedgerId).toBe('brand-resolved-999');
  });

  it('rejects partial refunds when cumulative refunded amount exceeds order totalAmount', async () => {
    const fakeUow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"Order"')) {
          return {
            id: 'ord-2',
            branchId: 'branch-1',
            totalAmount: '20.00',
            idempotencyKey: 'uk_gw_2',
          };
        }
        return null;
      },
      queryMany: async () => [
        {
          orderId: 'ord-2',
          accountCode: 'MERCHANT_PAYABLE',
          creditAmount: '0.00',
          debitAmount: '15.00',
        },
      ],
    });

    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => null,
    };
    const fakeCommitter: DomainEventCommitter = {
      commit: async () => {},
    };

    const req = {
      requestId: 'req-ref-2',
      actorId: 'staff-1',
      actorSource: 'POS_STAFF' as const,
      brandId: 'brand-1',
      branchId: 'branch-1',
      permissions: [
        'orders:refund:create' as const,
      ],
    };

    const handler = new RefundOrderCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      new BillingLookupAdapter(new ReadRepository(fakeUow)),
      new DeterministicMockGateway(),
      createFakeRedis() as never,
      new AuthorizationPolicy(req),
      req,
    );

    const res = await handler.execute({
      orderId: 'ord-2',
      amount: '10.00',
      reason: 'Second partial refund exceeding £20 total',
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('INVALID_REFUND');
  });

  it('does not double-count rehydrated event-store balances with FinancialLedger read-model rows on SettleMerchant', async () => {
    const fakeUow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"Brand"')) {
          return {
            id: 'brand-1',
            isActiveOverride: true,
          };
        }
        if (compiled.text.includes('"AggregateMemento"')) {
          return {
            aggregateId: 'brand-1',
            aggregateType: 'FinancialLedgerAggregate',
            version: 1,
            snapshot: {
              brandId: 'brand-1',
              merchantPayable: '20.40',
              cashCommissionReceivable: '0.00',
              settledOrderIds: [
                'ord-1',
              ],
              refundedByOrderId: {},
            },
            createdAt: new Date(),
          };
        }
        return null;
      },
      queryMany: async (compiled) => {
        if (compiled.text.includes('"FinancialLedger"')) {
          return [
            {
              orderId: 'ord-1',
              accountCode: 'MERCHANT_PAYABLE',
              creditAmount: '20.40',
              debitAmount: '0.00',
            },
          ];
        }
        return [];
      },
    });

    const eventStore = new PgEventStore(fakeUow);
    const committer: DomainEventCommitter = {
      commit: async () => {},
    };
    const req = {
      requestId: 'req-settle-1',
      actorId: 'staff-1',
      actorSource: 'POS_STAFF' as const,
      brandId: 'brand-1',
      branchId: 'branch-1',
      permissions: [
        'ledger:entry:read' as const,
      ],
    };

    const handler = new SettleMerchantCommandHandler(
      eventStore,
      committer,
      new BillingLookupAdapter(new ReadRepository(fakeUow)),
      new AuthorizationPolicy(req),
      req,
    );

    const res = await handler.execute({
      brandId: 'brand-1',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.netPayout).toBe('20.40');
    }
  });
});

describe('OrderSettlementFinancialsRequestedEventHandler — Atomic Claim & Post-Commit Publishing', () => {
  it('claims consumerScopedEventId idempotently and publishes BillingSettlementRecorded strictly AFTER transaction commits', async () => {
    const timeline: string[] = [];
    const bus = new InMemoryEventBus();
    bus.subscribe('BillingSettlementRecorded', async () => {
      timeline.push('EVENT_PUBLISHED');
    });
    const baseUow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          return {
            eventId: 'claimed-1',
          };
        }
        if (compiled.text.includes('"Brand"')) {
          return {
            platformFeeRate: '15.00',
          };
        }
        return null;
      },
      queryMany: async () => [],
      execute: async () => {
        timeline.push('TX_WRITE');
        return 1;
      },
    });
    const uow = Object.assign({}, baseUow, {
      transaction: async <T>(work: Parameters<typeof baseUow.transaction<T>>[0]): Promise<T> => {
        timeline.push('TX_BEGIN');
        const out = await baseUow.transaction(work);
        timeline.push('TX_COMMIT');
        return out;
      },
    });
    const eventStore = new PgEventStore(uow);
    const committer = new PgDomainEventCommitter(uow, eventStore, bus);
    const cmdHandler = new RecordOrderFinancialsCommandHandler(
      eventStore,
      committer,
      new BillingLookupAdapter(new ReadRepository(uow)),
    );
    const handler = new OrderSettlementFinancialsRequestedEventHandler(uow, cmdHandler);
    await handler.execute({
      eventId: 'evt-post-1',
      aggregateId: 'ord-1',
      aggregateType: 'Order',
      eventType: 'OrderSettlementFinancialsRequested',
      version: 1,
      occurredAt: new Date(),
      payload: {
        orderId: 'ord-1',
        branchId: 'b-1',
        brandId: 'r-1',
        paymentMethod: 'ONLINE_GATEWAY',
        subtotal: '20.00',
        vat: '4.00',
        deliveryFee: '0.00',
        loyaltyDiscount: '0.00',
        allowLoyaltyEarn: true,
      },
      metadata: {
        actorId: 'sys',
      },
    });
    expect(timeline.indexOf('EVENT_PUBLISHED')).toBeGreaterThan(timeline.indexOf('TX_COMMIT'));
  });
});
