import { CategoryTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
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
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListBrandCategoriesQuery): Promise<BrandCategoryDto[]> {
    const access = this.authz.assertBrandAccess(query.brandId);
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const permCheck = this.authz.assertAnyPermission([
      'catalog:item:read',
      'catalog:item:create',
      'catalog:item:update',
      'catalog:price:update',
      'catalog:price:review',
      'catalog:policy:update',
      'platform:support:catalog-override',
    ]);
    if (!permCheck.ok) {
      throw new DomainError(permCheck.error.code, permCheck.error.message, 403);
    }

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
