import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { PosDeviceAggregate } from '@/iam/domain/pos-device-aggregate';

export interface UnpairPosDeviceCommand extends Command {
  readonly rawDeviceToken?: string | null;
}

// Rehydrate -> PosDeviceAggregate.unpairAndSoftDelete -> PosDeviceUnpaired -> DomainEventCommitter
export class UnpairPosDeviceCommandHandler implements CommandHandler<UnpairPosDeviceCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UnpairPosDeviceCommand): Promise<Result<void>> {
    const permCheck = this.authz.assertPermission('pos:devices:pair');
    if (!permCheck.ok) return permCheck;

    const deviceId = await this.directory.findDeviceIdByRawToken(cmd.rawDeviceToken);
    if (!deviceId) {
      return ok(undefined);
    }

    const baseline = await this.directory.loadDeviceBaseline(deviceId);
    const aggregate = await this.rehydrator.rehydrate(deviceId, PosDeviceAggregate.empty, baseline);
    if (!aggregate) {
      return err(new DomainError('DEVICE_NOT_FOUND', 'Paired POS terminal not found.', 404));
    }

    const snap = aggregate.snapshot;
    const brandAccess = this.authz.assertBrandAccess(snap.brandId, 'pos:devices:pair');
    if (!brandAccess.ok) {
      const branchAccess = this.authz.assertBranchAccess(snap.branchId, 'pos:devices:pair');
      if (!branchAccess.ok) return branchAccess;
    }

    const unpairRes = aggregate.unpairAndSoftDelete(this.request.actorId, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: snap.brandId,
    });
    if (!unpairRes.ok) return unpairRes;

    // Commit PosDeviceUnpaired event & notify PosDeviceUnpairedEventHandler
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
