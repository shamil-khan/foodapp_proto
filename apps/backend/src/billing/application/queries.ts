import { BrandTable, FinancialLedgerTable, MerchantSettlementTable, sqlSelect } from '@foodapp/db';
import type { BillingRepository } from '@/billing/infrastructure/billing-repository';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandBillingSummaryDto {
  readonly brandId: string;
  readonly currencyCode: string;
  readonly unsettledOnlinePayable: string;
  readonly unsettledCashReceivable: string;
  readonly recentJournalLines: {
    readonly id: string;
    readonly orderId: string | null;
    readonly accountCode: string;
    readonly entryType: 'DEBIT' | 'CREDIT';
    readonly amount: string;
    readonly description: string;
    readonly createdAt: string;
  }[];
  readonly settlements: {
    readonly id: string;
    readonly grossOnlinePayable: string;
    readonly cashCommissionReceivable: string;
    readonly loyaltyFeeOffset: string;
    readonly netPayout: string;
    readonly status: string;
    readonly payoutReference: string | null;
  }[];
}

export interface GetBrandBillingQuery extends Query<BrandBillingSummaryDto> {
  readonly brandId: string;
}

export class GetBrandBillingHandler
  implements QueryHandler<GetBrandBillingQuery, BrandBillingSummaryDto>
{
  private readonly readRepo: ReadRepository;
  private readonly repo: BillingRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, repo: BillingRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.repo = repo;
    this.authz = authz;
  }

  async execute(query: GetBrandBillingQuery): Promise<BrandBillingSummaryDto> {
    if (!this.authz.isPlatformAdmin()) {
      const access = this.authz.assertBrandAccess(query.brandId, 'ledger:read');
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
        .whereEq(rCols.id, query.brandId)
        .activeOnly()
        .compile(),
    );
    if (!brandRow) {
      throw new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404);
    }

    const state = await this.repo.loadBrandLedgerState(query.brandId);
    const fCols = FinancialLedgerTable.cols;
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
      .whereEq(fCols.brandId, query.brandId)
      .activeOnly()
      .orderBy(fCols.createdAt, 'DESC')
      .take(50)
      .compile();

    const mCols = MerchantSettlementTable.cols;
    const sQ = sqlSelect(MerchantSettlementTable)
      .whereEq(mCols.brandId, query.brandId)
      .activeOnly()
      .orderBy(mCols.createdAt, 'DESC')
      .take(20)
      .compile();

    const [jRows, sRows] = await Promise.all([
      this.readRepo.findMany(jQ),
      this.readRepo.findMany(sQ),
    ]);

    return {
      brandId: query.brandId,
      currencyCode: brandRow.currencyCode,
      unsettledOnlinePayable: state.merchantPayable,
      unsettledCashReceivable: state.cashCommissionReceivable,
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
