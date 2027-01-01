import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { PosTerminalAggregate } from '@/iam/domain/pos-terminal-aggregate';

export interface UnpairPosTerminalCommand extends Command {
  readonly rawDeviceToken?: string | null;
}

// Rehydrate -> PosTerminalAggregate.unpairAndSoftDelete -> PosTerminalUnpaired -> DomainEventCommitter
export class UnpairPosTerminalCommandHandler implements CommandHandler<UnpairPosTerminalCommand> {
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

  async execute(cmd: UnpairPosTerminalCommand): Promise<Result<void>> {
    const permCheck = this.authz.assertPermission('pos:terminal:unpair');
    if (!permCheck.ok) return permCheck;

    const deviceId = await this.directory.findDeviceIdByRawToken(cmd.rawDeviceToken);
    if (!deviceId) {
      return ok(undefined);
    }

    const baseline = await this.directory.loadTerminalBaseline(deviceId);
    const aggregate = await this.rehydrator.rehydrate(
      deviceId,
      PosTerminalAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(new DomainError('DEVICE_NOT_FOUND', 'Paired POS terminal not found.', 404));
    }

    const snap = aggregate.snapshot;
    const brandAccess = this.authz.assertBrandAccess(snap.brandId, 'pos:terminal:unpair');
    if (!brandAccess.ok) {
      const branchAccess = this.authz.assertBranchAccess(snap.branchId, 'pos:terminal:unpair');
      if (!branchAccess.ok) return branchAccess;
    }

    const unpairRes = aggregate.unpairAndSoftDelete(this.request.actorId, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: snap.brandId,
    });
    if (!unpairRes.ok) return unpairRes;

    // Commit PosTerminalUnpaired event & notify PosTerminalUnpairedEventHandler
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
