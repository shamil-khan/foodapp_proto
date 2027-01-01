import { CatalogItemAggregate } from '@/catalog/domain/catalog-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface ReviewPriceOverrideCommand extends Command {
  readonly branchId: string;
  readonly catalogItemId: string;
  readonly decision: 'APPROVED' | 'REJECTED';
  readonly reviewNote?: string;
}

// Rehydrates CatalogItemAggregate with v0 baseline, approves or rejects pending branch price changes, and commits
export class ReviewPriceOverrideCommandHandler
  implements CommandHandler<ReviewPriceOverrideCommand>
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

  async execute(cmd: ReviewPriceOverrideCommand): Promise<Result<void>> {
    const baseline = await this.lookup.findCatalogItemBaseline(cmd.catalogItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.catalogItemId,
      CatalogItemAggregate.empty,
      baseline ?? undefined,
    );
    if (!item || item.snapshot.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const access = this.authz.assertBrandAccess(item.snapshot.brandId, 'catalog:price:review');
    if (!access.ok) return access;

    const branch = await this.lookup.findBranchContext(cmd.branchId);
    if (!branch || branch.brandId !== item.snapshot.brandId) {
      return err(
        new DomainError(
          'TENANT_FORBIDDEN',
          'Menu item does not belong to target branch brand.',
          403,
        ),
      );
    }

    const overrideRow = await this.lookup.findBranchCatalogOverrideRow(
      cmd.branchId,
      cmd.catalogItemId,
    );
    if (!overrideRow) {
      return err(
        new DomainError('OVERRIDE_NOT_FOUND', 'No pending price change found for this item.', 404),
      );
    }

    const reviewRes = item.reviewBranchOverride(
      {
        branchId: cmd.branchId,
        overrideRowId: overrideRow.id,
        currentStatus: overrideRow.approvalStatus,
        currentApprovedPrice: overrideRow.priceOverride,
        pendingPriceOverride: overrideRow.pendingPriceOverride,
        decision: cmd.decision,
        reviewNote: cmd.reviewNote,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: item.snapshot.brandId,
      },
    );
    if (!reviewRes.ok) return reviewRes;

    await this.committer.commit(item);
    return ok(undefined);
  }
}
