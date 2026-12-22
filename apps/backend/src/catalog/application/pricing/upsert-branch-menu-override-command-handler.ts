import type { BranchMenuOverrideOutcome } from '@/catalog/domain/catalog-events';
import { MenuItemAggregate } from '@/catalog/domain/menu-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export type UpsertBranchMenuOverrideResultDto = BranchMenuOverrideOutcome;

export interface UpsertBranchMenuOverrideCommand
  extends Command<UpsertBranchMenuOverrideResultDto> {
  readonly branchId?: string;
  readonly menuItemId: string;
  readonly isIncluded?: boolean;
  readonly isAvailable?: boolean;
  readonly priceOverride?: number | null;
}

// Rehydrates MenuItemAggregate with v0 baseline, evaluates pricing governance rules, and commits BranchMenuOverrideUpserted
export class UpsertBranchMenuOverrideCommandHandler
  implements CommandHandler<UpsertBranchMenuOverrideCommand, UpsertBranchMenuOverrideResultDto>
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

  async execute(
    cmd: UpsertBranchMenuOverrideCommand,
  ): Promise<Result<UpsertBranchMenuOverrideResultDto>> {
    const branchId = cmd.branchId ?? this.request.branchId;
    if (!branchId) {
      return err(new DomainError('MISSING_BRANCH', 'Active branch context required.', 400));
    }

    const requiredRight =
      cmd.priceOverride !== undefined ? 'catalog:price:update' : 'catalog:menu:manage';
    const access = this.authz.assertBranchAccess(branchId, requiredRight);
    if (!access.ok) return access;
    if (cmd.isIncluded !== undefined && !this.authz.isPlatformAdmin()) {
      const managePerm = this.authz.assertPermission('catalog:menu:manage');
      if (!managePerm.ok) return managePerm;
    }

    const baseline = await this.lookup.findMenuItemBaseline(cmd.menuItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.menuItemId,
      MenuItemAggregate.empty,
      baseline ?? undefined,
    );
    if (!item || item.snapshot.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const branch = await this.lookup.findBranchContext(branchId);
    if (!branch || branch.brandId !== item.snapshot.brandId) {
      return err(
        new DomainError('TENANT_FORBIDDEN', 'Menu item does not belong to this branch brand.', 403),
      );
    }

    const policy = await this.lookup.findEffectivePricingPolicy(branch.brandId, branchId);
    const canApproveDirectly = this.authz.hasPermission('catalog:price:approve');

    const res = item.requestBranchOverride(
      {
        branchId,
        defaultIncluded: branch.menuSelectionMode === 'OPT_OUT_DEFAULT',
        isIncluded: cmd.isIncluded,
        isAvailable: cmd.isAvailable,
        priceOverride: cmd.priceOverride,
        policy,
        canApproveDirectly,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: branch.brandId,
      },
    );
    if (!res.ok) return res;

    await this.committer.commit(item);
    return ok(res.value);
  }
}
