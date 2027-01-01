import { BrandPaymentCardTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface SavedBrandCardDto {
  readonly id: string;
  readonly brandId: string;
  readonly gatewayCode: string;
  readonly cardBrand: string;
  readonly last4: string;
  readonly expiryMonth: number;
  readonly expiryYear: number;
  readonly holderName: string;
  readonly billingPostcode: string | null;
  readonly billingCountryCode: string;
  readonly isPrimary: boolean;
  readonly status: string;
}

export interface ListBrandPaymentCardsQuery extends Query<SavedBrandCardDto[]> {
  readonly brandId?: string;
}

// Lists saved tokenized B2B subscription payment cards via ReadRepository
export class ListBrandPaymentCardsQueryHandler
  implements QueryHandler<ListBrandPaymentCardsQuery, SavedBrandCardDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: ListBrandPaymentCardsQuery): Promise<SavedBrandCardDto[]> {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'ledger:saved-card:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const cCols = BrandPaymentCardTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(BrandPaymentCardTable)
        .whereEq(cCols.brandId, brandId)
        .activeOnly()
        .orderBy(cCols.isPrimary, 'DESC')
        .orderBy(cCols.createdAt, 'DESC')
        .compile(),
    );

    return rows.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      gatewayCode: r.gatewayCode,
      cardBrand: r.cardBrand,
      last4: r.last4,
      expiryMonth: r.expiryMonth,
      expiryYear: r.expiryYear,
      holderName: r.holderName,
      billingPostcode: r.billingPostcode,
      billingCountryCode: r.billingCountryCode,
      isPrimary: r.isPrimary,
      status: r.status,
    }));
  }
}
