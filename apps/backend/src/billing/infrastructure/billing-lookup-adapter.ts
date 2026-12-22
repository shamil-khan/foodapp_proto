import {
  BrandBranchTable,
  BrandTable,
  FinancialLedgerTable,
  OrderTable,
  sqlSelect,
} from '@foodapp/db';
import Decimal from 'decimal.js';
import type { FinancialLedgerState } from '@/billing/domain/financial-ledger-aggregate';
import { formatMoney } from '@/core/domain/money';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface RefundTargetOrderRecord {
  readonly id: string;
  readonly branchId: string;
  readonly totalAmount: string;
  readonly idempotencyKey: string | null;
}

export interface BrandSettlementLookupRecord {
  readonly id: string;
  readonly isActiveOverride: boolean;
}

interface UnsettledLedgerRow {
  readonly orderId: string | null;
  readonly accountCode: string;
  readonly creditAmount: string;
  readonly debitAmount: string;
}

interface LedgerAccumulator {
  payable: Decimal;
  cashReceivable: Decimal;
  readonly settledOrderIds: Set<string>;
  readonly refundedByOrderId: Record<string, string>;
}

// Pure read-only lookup & v0 ledger baseline adapter for Billing commands and services
export class BillingLookupAdapter {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  // Folds a single unsettled FinancialLedger row into running merchant balances
  private accumulateLedgerRow(acc: LedgerAccumulator, row: UnsettledLedgerRow): void {
    const credit = new Decimal(row.creditAmount);
    const debit = new Decimal(row.debitAmount);

    if (row.accountCode === 'MERCHANT_PAYABLE') {
      acc.payable = acc.payable.plus(credit).minus(debit);
      if (row.orderId && credit.gt(0)) {
        acc.settledOrderIds.add(row.orderId);
      }
      if (row.orderId && debit.gt(0)) {
        const prev = new Decimal(acc.refundedByOrderId[row.orderId] ?? '0.00');
        acc.refundedByOrderId[row.orderId] = formatMoney(prev.plus(debit));
      }
      return;
    }

    if (row.accountCode === 'MERCHANT_CASH_RECEIVABLE') {
      acc.cashReceivable = acc.cashReceivable.plus(debit).minus(credit);
      if (row.orderId && debit.gt(0)) {
        acc.settledOrderIds.add(row.orderId);
      }
    }
  }

  // Loads v0 baseline ledger balances and per-order refunded totals from unsettled FinancialLedger rows
  async loadLedgerBaseline(brandId: string): Promise<FinancialLedgerState> {
    const fCols = FinancialLedgerTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(FinancialLedgerTable)
        .select([
          fCols.orderId,
          fCols.accountCode,
          fCols.creditAmount,
          fCols.debitAmount,
        ])
        .whereEq(fCols.brandId, brandId)
        .whereNull(fCols.settlementId)
        .activeOnly()
        .compile(),
    );

    const acc: LedgerAccumulator = {
      payable: new Decimal(0),
      cashReceivable: new Decimal(0),
      settledOrderIds: new Set<string>(),
      refundedByOrderId: {},
    };

    for (const row of rows) {
      this.accumulateLedgerRow(acc, row);
    }

    return {
      brandId,
      merchantPayable: formatMoney(acc.payable),
      cashCommissionReceivable: formatMoney(acc.cashReceivable),
      settledOrderIds: Array.from(acc.settledOrderIds),
      refundedByOrderId: acc.refundedByOrderId,
    };
  }

  // Loads minimal order fields required to validate and execute a gateway refund
  async findOrderForRefund(orderId: string): Promise<RefundTargetOrderRecord | null> {
    const oCols = OrderTable.cols;
    return this.readRepo.findOne(
      sqlSelect(OrderTable)
        .select([
          oCols.id,
          oCols.branchId,
          oCols.totalAmount,
          oCols.idempotencyKey,
        ])
        .whereEq(oCols.id, orderId)
        .activeOnly()
        .compile(),
    );
  }

  // Resolves owning brandId for a branch when request.brandId is absent
  async findBrandIdByBranch(branchId: string): Promise<string | null> {
    const bCols = BrandBranchTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
    return row?.brandId ?? null;
  }

  // Computes cumulative refunded amount across all FinancialLedger entries for an order
  async getRefundedAmountForOrder(orderId: string): Promise<string> {
    const fCols = FinancialLedgerTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(FinancialLedgerTable)
        .select([
          fCols.debitAmount,
        ])
        .whereEq(fCols.orderId, orderId)
        .whereEq(fCols.accountCode, 'MERCHANT_PAYABLE')
        .activeOnly()
        .compile(),
    );
    const total = rows.reduce((acc, r) => acc.plus(new Decimal(r.debitAmount)), new Decimal(0));
    return formatMoney(total);
  }

  // Loads brand active override flag for B2B merchant settlement validation
  async findBrandForSettlement(brandId: string): Promise<BrandSettlementLookupRecord | null> {
    const rCols = BrandTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
  }

  // Reads configured platform commission rate percentage for a brand
  async getBrandPlatformFeeRate(brandId: string): Promise<Decimal> {
    const rCols = BrandTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.platformFeeRate,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
    return new Decimal(row?.platformFeeRate ?? '15.00');
  }
}
