import * as crypto from 'node:crypto';
import { RegionalBillingPolicyAggregate } from '@/billing/domain/regional-billing-policy-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import type { BillingPricingModel, BrandType } from '@/core/domain/shared-types';

export interface UpsertRegionalBillingPlanCommand
  extends Command<{
    readonly planId: string;
  }> {
  readonly planId?: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly brandType: BrandType;
  readonly planCode: string;
  readonly name: string;
  readonly description?: string | null;
  readonly pricingModel: BillingPricingModel;
  readonly monthlyBaseFee: string;
  readonly commissionRatePercent: string;
  readonly freeTurnoverShieldAmount: string;
  readonly includedModuleKeys: readonly string[];
  readonly sortOrder?: number;
}

// Pure event-sourced CommandHandler committing RegionalBillingPlanUpserted to DomainEventStore
export class UpsertRegionalBillingPlanCommandHandler
  implements
    CommandHandler<
      UpsertRegionalBillingPlanCommand,
      {
        readonly planId: string;
      }
    >
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpsertRegionalBillingPlanCommand): Promise<
    Result<{
      readonly planId: string;
    }>
  > {
    const perm = this.authz.assertPermission(
      cmd.planId ? 'platform:billing-plan:update' : 'platform:billing-plan:create',
    );
    if (!perm.ok) return perm;

    const existing = cmd.planId ? await this.lookup.findBillingPlanById(cmd.planId) : null;
    const planId = existing?.id ?? cmd.planId ?? crypto.randomUUID();

    const agg =
      (await this.rehydrator.rehydrate(planId, RegionalBillingPolicyAggregate.empty)) ??
      RegionalBillingPolicyAggregate.empty(planId);
    const aggRes = agg.recordPlanUpsert(
      {
        isNew: !existing,
        countryCode: cmd.countryCode,
        currencyCode: cmd.currencyCode,
        brandType: cmd.brandType,
        planCode: cmd.planCode,
        name: cmd.name,
        description: cmd.description,
        pricingModel: cmd.pricingModel,
        monthlyBaseFee: cmd.monthlyBaseFee,
        commissionRatePercent: cmd.commissionRatePercent,
        freeTurnoverShieldAmount: cmd.freeTurnoverShieldAmount,
        includedModuleKeys: cmd.includedModuleKeys,
        sortOrder: cmd.sortOrder,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(agg);
    return ok({
      planId,
    });
  }
}
