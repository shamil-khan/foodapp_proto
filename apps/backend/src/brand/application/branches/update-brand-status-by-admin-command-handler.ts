import { BrandAggregate } from '@/brand/domain/brand-aggregate';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateBrandStatusByAdminCommand extends Command {
  readonly brandId: string;
  readonly isActive: boolean;
}

// Rehydrate -> BrandAggregate -> BrandStatusUpdatedByAdmin -> DomainEventCommitter
export class UpdateBrandStatusByAdminCommandHandler
  implements CommandHandler<UpdateBrandStatusByAdminCommand>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateBrandStatusByAdminCommand): Promise<Result<void>> {
    const permCheck = this.authz.assertPermission('platform:brand:status-update');
    if (!permCheck.ok) return permCheck;

    // Pure event-sourced rehydration from PgEventStore
    const aggregate = await this.rehydrator.rehydrate(cmd.brandId, BrandAggregate.empty);
    if (!aggregate) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }

    const res = aggregate.setAdminActiveStatus(cmd.isActive, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: cmd.brandId,
    });
    if (!res.ok) return res;

    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
