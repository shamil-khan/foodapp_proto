import type { PriceApprovalStatus } from '@foodapp/db';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpsertBranchMenuOverrideCommand
  extends Command<
    Result<{
      approvalStatus: PriceApprovalStatus;
      priceOverride: number | null;
      pendingPriceOverride: number | null;
    }>
  > {
  readonly branchId: string;
  readonly menuItemId: string;
  readonly isIncluded?: boolean;
  readonly isAvailable?: boolean;
  readonly proposedPrice?: number | null;
}

export class UpsertBranchMenuOverrideHandler
  implements
    CommandHandler<
      UpsertBranchMenuOverrideCommand,
      Result<{
        approvalStatus: PriceApprovalStatus;
        priceOverride: number | null;
        pendingPriceOverride: number | null;
      }>
    >
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpsertBranchMenuOverrideCommand) {
    const requiredRight =
      cmd.proposedPrice !== undefined ? 'catalog:price:update' : 'catalog:items:manage';
    const access = this.authz.assertBranchAccess(
      cmd.branchId,
      requiredRight,
      'platform:support:catalog-override',
    );
    if (!access.ok) return access;

    if (cmd.isIncluded !== undefined && !this.authz.isPlatformAdmin()) {
      const managePerm = this.authz.assertPermission('catalog:items:manage');
      if (!managePerm.ok) return managePerm;
    }

    const branch = await this.catalogRepo.findBranchProjection(cmd.branchId);
    if (!branch) return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));

    const itemAgg = await this.catalogRepo.loadMenuItemAggregate(cmd.menuItemId);
    if (!itemAgg) return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));

    if (
      itemAgg.snapshot.brandId !== branch.brandId ||
      (itemAgg.snapshot.branchId && itemAgg.snapshot.branchId !== cmd.branchId)
    ) {
      return err(
        new DomainError('TENANT_FORBIDDEN', 'Menu item does not belong to this branch.', 403),
      );
    }

    const policy = await this.catalogRepo.getEffectivePricingPolicy(branch.brandId, cmd.branchId);
    const decisionRes = itemAgg.evaluateBranchOverride(
      {
        branchId: cmd.branchId,
        menuSelectionMode: branch.menuSelectionMode,
        policy,
        canApproveDirectly: this.authz.hasPermission('catalog:price:approve'),
        isIncluded: cmd.isIncluded,
        isAvailable: cmd.isAvailable,
        proposedPrice: cmd.proposedPrice,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: branch.brandId,
      },
    );
    if (!decisionRes.ok) return decisionRes;

    await this.catalogRepo.saveBranchMenuOverride({
      aggregate: itemAgg,
      outcome: decisionRes.value,
      actorId: this.request.actorId,
    });

    return ok({
      approvalStatus: decisionRes.value.approvalStatus,
      priceOverride: decisionRes.value.priceOverride,
      pendingPriceOverride: decisionRes.value.pendingPriceOverride,
    });
  }
}
