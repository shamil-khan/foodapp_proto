import { CatalogItemAggregate } from '@/catalog/domain/catalog-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeleteCatalogItemCommand extends Command {
  readonly catalogItemId: string;
}

// Rehydrates CatalogItemAggregate with v0 baseline, marks it deleted, and commits CatalogItemDeleted
export class DeleteCatalogItemCommandHandler implements CommandHandler<DeleteCatalogItemCommand> {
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

  async execute(cmd: DeleteCatalogItemCommand): Promise<Result<void>> {
    const baseline = await this.lookup.findCatalogItemBaseline(cmd.catalogItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.catalogItemId,
      CatalogItemAggregate.empty,
      baseline ?? undefined,
    );
    if (!item || item.snapshot.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const access = item.snapshot.branchId
      ? this.authz.assertBranchAccess(item.snapshot.branchId, 'catalog:item:delete')
      : this.authz.assertBrandAccess(item.snapshot.brandId, 'catalog:item:delete');
    if (!access.ok) return access;

    const delRes = item.markDeleted({
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: item.snapshot.brandId,
    });
    if (!delRes.ok) return delRes;

    await this.committer.commit(item);
    return ok(undefined);
  }
}
