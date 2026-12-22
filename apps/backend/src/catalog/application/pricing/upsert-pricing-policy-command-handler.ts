import type { MenuPricingMode } from '@/catalog/domain/catalog-events';
import { PricingPolicyAggregate } from '@/catalog/domain/pricing-policy-aggregate';
import type { PricingPolicyConfig } from '@/catalog/domain/pricing-workflow';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpsertPricingPolicyCommand extends Command {
  readonly brandId?: string;
  readonly branchId?: string | null;
  readonly menuPricingMode?: MenuPricingMode;
  readonly maxDirectPriceDeltaPercent?: number;
  readonly allowBranchLocalItems?: boolean;
  readonly maxDirectOrderDiscountPercent?: number;
  readonly allowFullCompWaiveOff?: boolean;
  readonly requireReasonForCompOrDiscount?: boolean;
  readonly maxDirectRefundAmount?: number;
}

// Rehydrates PricingPolicyAggregate with v0 baseline, merges changes, and commits PricingPolicyUpserted
export class UpsertPricingPolicyCommandHandler
  implements CommandHandler<UpsertPricingPolicyCommand>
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

  private mergePolicyConfig(
    cmd: UpsertPricingPolicyCommand,
    current: PricingPolicyConfig,
  ): PricingPolicyConfig {
    return {
      menuPricingMode: cmd.menuPricingMode ?? current.menuPricingMode,
      maxDirectPriceDeltaPercent:
        cmd.maxDirectPriceDeltaPercent ?? current.maxDirectPriceDeltaPercent,
      allowBranchLocalItems: cmd.allowBranchLocalItems ?? current.allowBranchLocalItems,
      maxDirectOrderDiscountPercent:
        cmd.maxDirectOrderDiscountPercent ?? current.maxDirectOrderDiscountPercent,
      allowFullCompWaiveOff: cmd.allowFullCompWaiveOff ?? current.allowFullCompWaiveOff,
      requireReasonForCompOrDiscount:
        cmd.requireReasonForCompOrDiscount ?? current.requireReasonForCompOrDiscount,
      maxDirectRefundAmount: cmd.maxDirectRefundAmount ?? current.maxDirectRefundAmount,
    };
  }

  async execute(cmd: UpsertPricingPolicyCommand): Promise<Result<void>> {
    const brandId = cmd.brandId ?? this.request.brandId;
    if (!brandId) {
      return err(new DomainError('MISSING_TENANT', 'Brand tenant context required.', 400));
    }

    const access = this.authz.assertBrandAccess(brandId, 'pricing:policy:manage');
    if (!access.ok) return access;

    if (cmd.branchId) {
      const branch = await this.lookup.findBranchContext(cmd.branchId);
      if (!branch || branch.brandId !== brandId) {
        return err(
          new DomainError('BRANCH_NOT_FOUND', 'Target branch does not belong to brand.', 404),
        );
      }
    }

    const current = await this.lookup.findEffectivePricingPolicy(brandId, cmd.branchId ?? null);
    const target = await this.lookup.findPricingPolicyTarget(brandId, cmd.branchId ?? null);

    const policy =
      (await this.rehydrator.rehydrate(
        target.policyId,
        PricingPolicyAggregate.empty,
        target.baseline,
      )) ?? PricingPolicyAggregate.empty(target.policyId);

    const nextConfig = this.mergePolicyConfig(cmd, current);

    const res = policy.upsert(
      {
        brandId,
        branchId: cmd.branchId ?? null,
        config: nextConfig,
        isNew: target.isNew,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!res.ok) return res;

    await this.committer.commit(policy);
    return ok(undefined);
  }
}
