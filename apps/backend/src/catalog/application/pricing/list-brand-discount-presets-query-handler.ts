import { BrandDiscountPresetTable, BrandTable, sqlSelect } from '@foodapp/db';
import type { DiscountPresetType } from '@/catalog/domain/catalog-events';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandDiscountPresetDto {
  readonly id: string;
  readonly brandId: string;
  readonly label: string;
  readonly discountType: DiscountPresetType;
  readonly discountValue: string;
  readonly isActive: boolean;
  readonly sortOrder: number;
}

export interface BrandDiscountPresetsResponseDto {
  readonly enableCustomerDiscounts: boolean;
  readonly presets: readonly BrandDiscountPresetDto[];
}

export interface ListBrandDiscountPresetsQuery extends Query<BrandDiscountPresetsResponseDto> {
  readonly brandId?: string;
}

// Lists brand quick floor discount presets and enableCustomerDiscounts toggle via ReadRepository
export class ListBrandDiscountPresetsQueryHandler
  implements QueryHandler<ListBrandDiscountPresetsQuery, BrandDiscountPresetsResponseDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: ListBrandDiscountPresetsQuery): Promise<BrandDiscountPresetsResponseDto> {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId);
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const rCols = BrandTable.cols;
    const brand = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.enableCustomerDiscounts,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
    if (!brand) {
      throw new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404);
    }

    const dCols = BrandDiscountPresetTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(BrandDiscountPresetTable)
        .whereEq(dCols.brandId, brandId)
        .activeOnly()
        .orderBy(dCols.sortOrder, 'ASC')
        .orderBy(dCols.label, 'ASC')
        .compile(),
    );

    return {
      enableCustomerDiscounts: brand.enableCustomerDiscounts,
      presets: rows.map((r) => ({
        id: r.id,
        brandId: r.brandId,
        label: r.label,
        discountType: r.discountType as DiscountPresetType,
        discountValue: r.discountValue,
        isActive: r.isActive,
        sortOrder: r.sortOrder,
      })),
    };
  }
}
