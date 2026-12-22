import { CategoryAggregate } from '@/catalog/domain/category-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeleteMenuCategoryCommand extends Command {
  readonly categoryId: string;
}

// Rehydrates CategoryAggregate with v0 baseline, marks it deleted, and commits CategoryDeleted
export class DeleteMenuCategoryCommandHandler implements CommandHandler<DeleteMenuCategoryCommand> {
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

  async execute(cmd: DeleteMenuCategoryCommand): Promise<Result<void>> {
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

    if (await this.lookup.hasActiveItemsInCategory(cmd.categoryId)) {
      return err(
        new DomainError(
          'CATEGORY_IN_USE',
          'Cannot delete category while active menu items still belong to it.',
          409,
        ),
      );
    }

    const delRes = category.markDeleted({
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: category.snapshot.brandId,
    });
    if (!delRes.ok) return delRes;

    await this.committer.commit(category);
    return ok(undefined);
  }
}
