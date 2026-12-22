import type { HomePickupPrivacyMode, MenuSelectionMode } from '@foodapp/db';
import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateBranchSettingsCommand extends Command {
  readonly branchId: string;
  readonly county?: string | null;
  readonly servesOnline?: boolean;
  readonly supportsDineIn?: boolean;
  readonly supportsTakeaway?: boolean;
  readonly supportsPlatformDelivery?: boolean;
  readonly homePickupPrivacyMode?: HomePickupPrivacyMode;
  readonly dropPointConfig?: DropPointConfig | null;
  readonly menuSelectionMode?: MenuSelectionMode;
  readonly scheduleConfig?: Record<string, unknown>;
  readonly contactPersonName?: string;
  readonly contactPersonPhone?: string;
  readonly contactPersonEmail?: string | null;
}

// Rehydrate -> BranchAggregate -> BranchSettingsUpdated -> DomainEventCommitter
export class UpdateBranchSettingsCommandHandler
  implements CommandHandler<UpdateBranchSettingsCommand>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateBranchSettingsCommand): Promise<Result<void>> {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'branch:settings:manage');
    if (!access.ok) return access;

    const baseline = await this.lookup.loadBranchBaseline(cmd.branchId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.branchId,
      BranchAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const updateRes = aggregate.updateSettings(
      {
        county: cmd.county,
        servesOnline: cmd.servesOnline,
        supportsDineIn: cmd.supportsDineIn,
        supportsTakeaway: cmd.supportsTakeaway,
        supportsPlatformDelivery: cmd.supportsPlatformDelivery,
        homePickupPrivacyMode: cmd.homePickupPrivacyMode,
        dropPointConfig: cmd.dropPointConfig,
        menuSelectionMode: cmd.menuSelectionMode,
        scheduleConfig: cmd.scheduleConfig,
        contactPersonName: cmd.contactPersonName,
        contactPersonPhone: cmd.contactPersonPhone,
        contactPersonEmail: cmd.contactPersonEmail,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: aggregate.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
