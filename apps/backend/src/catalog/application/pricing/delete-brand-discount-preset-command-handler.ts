import { BrandDiscountPresetAggregate } from '@/catalog/domain/brand-discount-preset-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeleteBrandDiscountPresetCommand extends Command {
  readonly presetId: string;
}

// Pure event-sourced CommandHandler emitting BrandDiscountPresetDeleted via DomainEventCommitter
export class DeleteBrandDiscountPresetCommandHandler
  implements CommandHandler<DeleteBrandDiscountPresetCommand>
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

  async execute(cmd: DeleteBrandDiscountPresetCommand): Promise<Result<void>> {
    const baseline = await this.lookup.findDiscountPresetBaseline(cmd.presetId);
    if (!baseline) {
      return err(new DomainError('PRESET_NOT_FOUND', 'Discount preset not found.', 404));
    }

    const access = this.authz.assertBrandAccess(baseline.brandId, 'catalog:policy:update');
    if (!access.ok) return access;

    let agg = await this.rehydrator.rehydrate(baseline.id, BrandDiscountPresetAggregate.empty);
    if (!agg) {
      agg = BrandDiscountPresetAggregate.fromSnapshot(baseline.id, baseline);
    }

    const res = agg.softDelete({
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: baseline.brandId,
    });
    if (!res.ok) return res;

    await this.committer.commit(agg);
    return ok(undefined);
  }
}
