import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { PosDeviceAggregate } from '@/iam/domain/pos-device-aggregate';

export interface RevokePosDeviceCommand extends Command {
  readonly deviceId: string;
}

// Rehydrate -> PosDeviceAggregate.revoke -> PosDeviceRevoked -> DomainEventCommitter
export class RevokePosDeviceCommandHandler implements CommandHandler<RevokePosDeviceCommand> {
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

  async execute(cmd: RevokePosDeviceCommand): Promise<Result<void>> {
    // Load v0 baseline for seeded/projected terminal rows and replay PgEventStore events
    const baseline = await this.directory.loadDeviceBaseline(cmd.deviceId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.deviceId,
      PosDeviceAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(new DomainError('DEVICE_NOT_FOUND', 'POS device not found.', 404));
    }

    const snap = aggregate.snapshot;
    const brandAccess = this.authz.assertBrandAccess(snap.brandId, 'pos:devices:pair');
    if (!brandAccess.ok) {
      const branchAccess = this.authz.assertBranchAccess(snap.branchId, 'pos:devices:pair');
      if (!branchAccess.ok) return branchAccess;
    }

    const revokeRes = aggregate.revoke(this.request.actorId, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: snap.brandId,
    });
    if (!revokeRes.ok) return revokeRes;

    // Commit PosDeviceRevoked event & notify PosDeviceRevokedEventHandler
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
