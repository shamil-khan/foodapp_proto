import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface RelocateBranchCommand
  extends Command<{
    readonly branchId: string;
  }> {
  readonly brandId: string;
  readonly branchId: string;
  readonly city: string;
  readonly county?: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly areaLocality?: string | null;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly auditReason: string;
}

// Relocates physical branch address, postcode sector, city, and coordinates with audit trail
export class RelocateBranchCommandHandler
  implements
    CommandHandler<
      RelocateBranchCommand,
      {
        readonly branchId: string;
      }
    >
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

  async execute(cmd: RelocateBranchCommand): Promise<
    Result<{
      readonly branchId: string;
    }>
  > {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'brand:branch:relocate');
    if (!access.ok) return access;

    // Pure event-sourced rehydration from PgEventStore (zero SQL baseline fallback)
    const agg = await this.rehydrator.rehydrate(cmd.branchId, BranchAggregate.empty);
    if (!agg || agg.snapshot.brandId !== cmd.brandId) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const relocateResult = agg.relocate(
      {
        city: cmd.city,
        county: cmd.county,
        postcodeSector: cmd.postcodeSector,
        streetAddress: cmd.streetAddress,
        areaLocality: cmd.areaLocality,
        latitude: cmd.latitude,
        longitude: cmd.longitude,
        auditReason: cmd.auditReason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!relocateResult.ok) return relocateResult;

    await this.committer.commit(agg);
    return ok({
      branchId: cmd.branchId,
    });
  }
}
