import { MenuItemAggregate } from '@/catalog/domain/menu-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateMenuItemPriceCommand extends Command {
  readonly branchId?: string;
  readonly menuItemId: string;
  readonly newBasePrice: number;
  readonly expectedRowVersion?: number;
}

// Rehydrates MenuItemAggregate with v0 baseline, updates its canonical basePrice, and commits MenuItemUpserted
export class UpdateMenuItemPriceCommandHandler
  implements CommandHandler<UpdateMenuItemPriceCommand>
{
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

  async execute(cmd: UpdateMenuItemPriceCommand): Promise<Result<void>> {
    const baseline = await this.lookup.findMenuItemBaseline(cmd.menuItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.menuItemId,
      MenuItemAggregate.empty,
      baseline ?? undefined,
    );
    if (!item || item.snapshot.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const access = item.snapshot.branchId
      ? this.authz.assertBranchAccess(item.snapshot.branchId, 'catalog:price:update')
      : this.authz.assertBrandAccess(item.snapshot.brandId, 'catalog:price:update');
    if (!access.ok) return access;

    if (cmd.branchId) {
      const branch = await this.lookup.findBranchContext(cmd.branchId);
      if (!branch || branch.brandId !== item.snapshot.brandId) {
        return err(new DomainError('TENANT_FORBIDDEN', 'Menu item belongs to another brand.', 403));
      }
    }

    if (
      cmd.expectedRowVersion !== undefined &&
      baseline?.rowVersion !== undefined &&
      baseline.rowVersion !== cmd.expectedRowVersion
    ) {
      return err(
        new DomainError(
          'CONCURRENCY_CONFLICT',
          `Menu item version mismatch: expected ${cmd.expectedRowVersion}, actual ${baseline.rowVersion}.`,
          409,
        ),
      );
    }

    const updateRes = item.updateDetails(
      {
        basePrice: cmd.newBasePrice,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: item.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    await this.committer.commit(item);
    return ok(undefined);
  }
}
