import type { BranchCatalogOverrideOutcome } from '@/catalog/domain/catalog-events';
import { CatalogItemAggregate } from '@/catalog/domain/catalog-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export type UpsertBranchCatalogOverrideResultDto = BranchCatalogOverrideOutcome;

export interface UpsertBranchCatalogOverrideCommand
  extends Command<UpsertBranchCatalogOverrideResultDto> {
  readonly branchId?: string;
  readonly catalogItemId: string;
  readonly isIncluded?: boolean;
  readonly isAvailable?: boolean;
  readonly priceOverride?: number | null;
}

// Rehydrates CatalogItemAggregate with v0 baseline, evaluates pricing governance rules, and commits BranchCatalogOverrideUpserted
export class UpsertBranchCatalogOverrideCommandHandler
  implements
    CommandHandler<UpsertBranchCatalogOverrideCommand, UpsertBranchCatalogOverrideResultDto>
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
    cmd: UpsertBranchCatalogOverrideCommand,
  ): Promise<Result<UpsertBranchCatalogOverrideResultDto>> {
    const branchId = cmd.branchId ?? this.request.branchId;
    if (!branchId) {
      return err(new DomainError('MISSING_BRANCH', 'Active branch context required.', 400));
    }

    const requiredRight =
      cmd.priceOverride !== undefined ? 'catalog:price:update' : 'catalog:item:update';
    const access = this.authz.assertBranchAccess(branchId, requiredRight);
    if (!access.ok) return access;
    if (cmd.isIncluded !== undefined && !this.authz.isPlatformAdmin()) {
      const managePerm = this.authz.assertPermission('catalog:item:update');
      if (!managePerm.ok) return managePerm;
    }

    const baseline = await this.lookup.findCatalogItemBaseline(cmd.catalogItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.catalogItemId,
      CatalogItemAggregate.empty,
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
    const canApproveDirectly = this.authz.hasPermission('catalog:price:review');

    const res = item.requestBranchOverride(
      {
        branchId,
        defaultIncluded: branch.catalogSelectionMode === 'OPT_OUT_DEFAULT',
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
