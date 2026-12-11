import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface ReviewPriceOverrideCommand extends Command<Result<void>> {
  readonly branchId: string;
  readonly menuItemId: string;
  readonly decision: 'APPROVED' | 'REJECTED';
  readonly reviewNote?: string;
}

/**
 * Approves or rejects a pending branch-level price override proposal.
 * Verifies branch authorization and brand ownership before mutating via MenuItemAggregate.
 */
export class ReviewPriceOverrideHandler
  implements CommandHandler<ReviewPriceOverrideCommand, Result<void>>
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: ReviewPriceOverrideCommand): Promise<Result<void>> {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'catalog:price:approve');
    if (!access.ok) return access;

    const itemAgg = await this.catalogRepo.loadMenuItemAggregate(cmd.menuItemId);
    if (!itemAgg) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const branch = await this.catalogRepo.findBranchProjection(cmd.branchId);
    if (!branch || branch.brandId !== itemAgg.snapshot.brandId) {
      return err(
        new DomainError(
          'TENANT_FORBIDDEN',
          'Menu item does not belong to the target branch brand.',
          403,
        ),
      );
    }

    const overrideRow = await this.catalogRepo.loadBranchMenuOverride(cmd.branchId, cmd.menuItemId);
    if (!overrideRow) {
      return err(
        new DomainError(
          'NO_PENDING_OVERRIDE',
          'No pending price override found for this item.',
          404,
        ),
      );
    }

    const reviewRes = itemAgg.reviewBranchPriceOverride(
      {
        branchId: cmd.branchId,
        currentStatus: overrideRow.approvalStatus,
        pendingPriceOverride: overrideRow.pendingPriceOverride,
        decision: cmd.decision,
        reviewNote: cmd.reviewNote,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: itemAgg.snapshot.brandId,
      },
    );
    if (!reviewRes.ok) return reviewRes;

    await this.catalogRepo.saveReviewedBranchOverride({
      aggregate: itemAgg,
      overrideRowId: overrideRow.id,
      review: reviewRes.value,
      actorId: this.request.actorId,
    });

    return ok(undefined);
  }
}
