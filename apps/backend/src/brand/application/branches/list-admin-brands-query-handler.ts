import { BrandBranchTable, BrandTable, sqlSelect } from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface AdminBrandSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly isActiveOverride: boolean;
  readonly brandType: string;
  readonly isPayoutHeld: boolean;
  readonly branchCount: number;
  readonly createdAt: string;
}

export interface ListAdminBrandsQuery extends Query<AdminBrandSummaryDto[]> {
  readonly search?: string;
}

// Lists all active and suspended brands with branch counts for platform admin oversight
export class ListAdminBrandsQueryHandler
  implements QueryHandler<ListAdminBrandsQuery, AdminBrandSummaryDto[]>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: ListAdminBrandsQuery): Promise<AdminBrandSummaryDto[]> {
    const rCols = BrandTable.cols;
    const builder = sqlSelect(BrandTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
        rCols.countryCode,
        rCols.currencyCode,
        rCols.isActiveOverride,
        rCols.brandType,
        rCols.isPayoutHeld,
        rCols.createdAt,
      ])
      .activeOnly();
    if (query.search?.trim()) {
      builder.whereILike(rCols.name, `%${query.search.trim()}%`);
    }
    const brands = await this.readRepo.findMany(builder.orderBy(rCols.createdAt, 'DESC').compile());
    if (brands.length === 0) return [];

    // Count active branches per brand in a single batch query
    const bCols = BrandBranchTable.cols;
    const branches = await this.readRepo.findMany(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
        ])
        .whereIn(
          bCols.brandId,
          brands.map((b) => b.id),
        )
        .activeOnly()
        .compile(),
    );
    const countMap = new Map<string, number>();
    for (const br of branches) {
      countMap.set(br.brandId, (countMap.get(br.brandId) ?? 0) + 1);
    }

    return brands.map((b) => ({
      id: b.id,
      name: b.name,
      handle: b.handle,
      countryCode: b.countryCode,
      currencyCode: b.currencyCode,
      isActiveOverride: b.isActiveOverride,
      brandType: b.brandType,
      isPayoutHeld: b.isPayoutHeld,
      branchCount: countMap.get(b.id) ?? 0,
      createdAt: new Date(b.createdAt).toISOString(),
    }));
  }
}
