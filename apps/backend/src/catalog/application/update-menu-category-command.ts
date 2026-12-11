import { assertBrandCatalogAuthority } from '@/catalog/application/catalog-command-helpers';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateMenuCategoryCommand extends Command<Result<void>> {
  readonly categoryId: string;
  readonly name?: string;
  readonly sortWeight?: number;
}

export class UpdateMenuCategoryHandler
  implements CommandHandler<UpdateMenuCategoryCommand, Result<void>>
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateMenuCategoryCommand): Promise<Result<void>> {
    const aggregate = await this.catalogRepo.loadCategoryAggregate(cmd.categoryId);
    if (!aggregate) {
      return err(new DomainError('CATEGORY_NOT_FOUND', 'Category not found.', 404));
    }

    const authCheck = assertBrandCatalogAuthority(this.authz, aggregate.snapshot.brandId);
    if (!authCheck.ok) return authCheck;

    const prevName = aggregate.snapshot.name;
    const updateRes = aggregate.updateDetails(cmd, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!updateRes.ok) return updateRes;

    const nextName = aggregate.snapshot.name;
    if (nextName.toLowerCase() !== prevName.toLowerCase()) {
      const dup = await this.catalogRepo.findCategoryByName(aggregate.snapshot.brandId, nextName);
      if (dup && dup.id !== aggregate.id) {
        return err(
          new DomainError(
            'CATEGORY_EXISTS',
            `Category "${nextName}" already exists in this brand.`,
            409,
          ),
        );
      }
    }

    await this.catalogRepo.saveCategoryAggregate({
      aggregate,
      mode: 'UPDATE',
      actorId: this.request.actorId,
    });

    return ok(undefined);
  }
}
