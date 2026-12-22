import { CategoryTable, sqlSelect } from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandCategoryDto {
  readonly id: string;
  readonly brandId: string;
  readonly name: string;
  readonly sortWeight: number;
}

export interface ListBrandCategoriesQuery extends Query<BrandCategoryDto[]> {
  readonly brandId: string;
}

// Lists active menu categories for a brand ordered by sortWeight and name
export class ListBrandCategoriesQueryHandler
  implements QueryHandler<ListBrandCategoriesQuery, BrandCategoryDto[]>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: ListBrandCategoriesQuery): Promise<BrandCategoryDto[]> {
    const cCols = CategoryTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.brandId,
          cCols.name,
          cCols.sortWeight,
        ])
        .whereEq(cCols.brandId, query.brandId)
        .activeOnly()
        .orderBy(cCols.sortWeight, 'ASC')
        .orderBy(cCols.name, 'ASC')
        .compile(),
    );

    return rows.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      name: r.name,
      sortWeight: r.sortWeight,
    }));
  }
}
