import { assertBrandCatalogAuthority } from '@/catalog/application/catalog-command-helpers';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeleteMenuCategoryCommand extends Command<Result<void>> {
  readonly categoryId: string;
}

export class DeleteMenuCategoryHandler
  implements CommandHandler<DeleteMenuCategoryCommand, Result<void>>
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: DeleteMenuCategoryCommand): Promise<Result<void>> {
    const aggregate = await this.catalogRepo.loadCategoryAggregate(cmd.categoryId);
    if (!aggregate) {
      return err(new DomainError('CATEGORY_NOT_FOUND', 'Category not found.', 404));
    }

    const authCheck = assertBrandCatalogAuthority(this.authz, aggregate.snapshot.brandId);
    if (!authCheck.ok) return authCheck;

    const inUse = await this.catalogRepo.categoryHasActiveItems(aggregate.id);
    const delRes = aggregate.softDelete(inUse, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!delRes.ok) return delRes;

    await this.catalogRepo.saveCategoryAggregate({
      aggregate,
      mode: 'DELETE',
      actorId: this.request.actorId,
    });

    return ok(undefined);
  }
}
