import { CategoryAggregate } from '@/catalog/domain/category-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateMenuCategoryCommand extends Command {
  readonly categoryId: string;
  readonly name?: string;
  readonly sortWeight?: number;
}

// Rehydrates CategoryAggregate with v0 baseline, applies updates, and commits CategoryUpserted
export class UpdateMenuCategoryCommandHandler implements CommandHandler<UpdateMenuCategoryCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: CatalogLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: CatalogLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateMenuCategoryCommand): Promise<Result<void>> {
    const baseline = await this.lookup.findCategoryBaseline(cmd.categoryId);
    const category = await this.rehydrator.rehydrate(
      cmd.categoryId,
      CategoryAggregate.empty,
      baseline ?? undefined,
    );
    if (!category || category.snapshot.isDeleted) {
      return err(new DomainError('CATEGORY_NOT_FOUND', 'Category not found.', 404));
    }

    const access = this.authz.assertBrandAccess(category.snapshot.brandId, 'catalog:menu:manage');
    if (!access.ok) return access;

    if (
      cmd.name !== undefined &&
      cmd.name.trim().toLowerCase() !== category.snapshot.name.toLowerCase()
    ) {
      const dup = await this.lookup.findCategoryByName(category.snapshot.brandId, cmd.name.trim());
      if (dup && dup.id !== category.id) {
        return err(
          new DomainError(
            'CATEGORY_EXISTS',
            `Category "${cmd.name.trim()}" already exists in this brand.`,
            409,
          ),
        );
      }
    }

    const updateRes = category.updateDetails(
      {
        name: cmd.name,
        sortWeight: cmd.sortWeight,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: category.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    await this.committer.commit(category);
    return ok(undefined);
  }
}
