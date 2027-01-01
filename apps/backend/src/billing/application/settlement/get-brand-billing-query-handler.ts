import { BrandTable, FinancialLedgerTable, MerchantSettlementTable, sqlSelect } from '@foodapp/db';
import Decimal from 'decimal.js';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { formatMoney } from '@/core/domain/money';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandBillingJournalLineDto {
  readonly id: string;
  readonly orderId: string | null;
  readonly accountCode: string;
  readonly entryType: 'DEBIT' | 'CREDIT';
  readonly amount: string;
  readonly description: string;
  readonly createdAt: string;
}

export interface BrandBillingSettlementDto {
  readonly id: string;
  readonly grossOnlinePayable: string;
  readonly cashCommissionReceivable: string;
  readonly loyaltyFeeOffset: string;
  readonly netPayout: string;
  readonly status: string;
  readonly payoutReference: string | null;
}

export interface BrandBillingSummaryDto {
  readonly brandId: string;
  readonly currencyCode: string;
  readonly unsettledOnlinePayable: string;
  readonly unsettledCashReceivable: string;
  readonly recentJournalLines: BrandBillingJournalLineDto[];
  readonly settlements: BrandBillingSettlementDto[];
}

export interface GetBrandBillingQuery extends Query<BrandBillingSummaryDto> {
  readonly brandId?: string;
}

// Read-only query handler returning unsettled ledger balances, journal lines, and merchant settlements
export class GetBrandBillingQueryHandler
  implements QueryHandler<GetBrandBillingQuery, BrandBillingSummaryDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: GetBrandBillingQuery): Promise<BrandBillingSummaryDto> {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    if (!this.authz.isPlatformAdmin()) {
      const access = this.authz.assertBrandAccess(brandId, 'ledger:entry:read');
      if (!access.ok) {
        throw new DomainError(access.error.code, access.error.message, 403);
      }
    }

    const rCols = BrandTable.cols;
    const brandRow = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.currencyCode,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
    if (!brandRow) {
      throw new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404);
    }

    const fCols = FinancialLedgerTable.cols;
    const unsettledQ = sqlSelect(FinancialLedgerTable)
      .select([
        fCols.accountCode,
        fCols.debitAmount,
        fCols.creditAmount,
      ])
      .whereEq(fCols.brandId, brandId)
      .whereNull(fCols.settlementId)
      .activeOnly()
      .compile();

    const jQ = sqlSelect(FinancialLedgerTable)
      .select([
        fCols.id,
        fCols.orderId,
        fCols.accountCode,
        fCols.debitAmount,
        fCols.creditAmount,
        fCols.description,
        fCols.createdAt,
      ])
      .whereEq(fCols.brandId, brandId)
      .activeOnly()
      .orderBy(fCols.createdAt, 'DESC')
      .take(50)
      .compile();

    const mCols = MerchantSettlementTable.cols;
    const sQ = sqlSelect(MerchantSettlementTable)
      .whereEq(mCols.brandId, brandId)
      .activeOnly()
      .orderBy(mCols.createdAt, 'DESC')
      .take(20)
      .compile();

    const [unsettledRows, jRows, sRows] = await Promise.all([
      this.readRepo.findMany(unsettledQ),
      this.readRepo.findMany(jQ),
      this.readRepo.findMany(sQ),
    ]);

    let payable = new Decimal(0);
    let cashReceivable = new Decimal(0);
    for (const r of unsettledRows) {
      const credit = new Decimal(r.creditAmount);
      const debit = new Decimal(r.debitAmount);
      if (r.accountCode === 'MERCHANT_PAYABLE') {
        payable = payable.plus(credit).minus(debit);
      } else if (r.accountCode === 'MERCHANT_CASH_RECEIVABLE') {
        cashReceivable = cashReceivable.plus(debit).minus(credit);
      }
    }

    return {
      brandId: brandId,
      currencyCode: brandRow.currencyCode,
      unsettledOnlinePayable: formatMoney(payable),
      unsettledCashReceivable: formatMoney(cashReceivable),
      recentJournalLines: jRows.map((r) => {
        const isDebit = Number.parseFloat(r.debitAmount) > 0;
        return {
          id: r.id,
          orderId: r.orderId,
          accountCode: r.accountCode,
          entryType: isDebit ? ('DEBIT' as const) : ('CREDIT' as const),
          amount: isDebit ? r.debitAmount : r.creditAmount,
          description: r.description ?? '',
          createdAt: new Date(r.createdAt).toISOString(),
        };
      }),
      settlements: sRows.map((s) => ({
        id: s.id,
        grossOnlinePayable: s.grossOnlinePayable,
        cashCommissionReceivable: s.cashCommissionReceivable,
        loyaltyFeeOffset: s.loyaltyFeeOffset,
        netPayout: s.netPayout,
        status: s.status,
        payoutReference: s.payoutReference,
      })),
    };
  }
}
