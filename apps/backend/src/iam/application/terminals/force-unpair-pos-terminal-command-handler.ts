import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { PosTerminalAggregate } from '@/iam/domain/pos-terminal-aggregate';

export interface ForceUnpairPosTerminalCommand extends Command {
  readonly deviceId: string;
  readonly auditReason: string;
  readonly recoveryBundleSha256?: string;
  readonly noOfflineOrdersConfirmed?: boolean;
}

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

// Break-glass manager force-unpair command freeing stationNumber after encrypted offline recovery export
export class ForceUnpairPosTerminalCommandHandler
  implements CommandHandler<ForceUnpairPosTerminalCommand>
{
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

  async execute(cmd: ForceUnpairPosTerminalCommand): Promise<Result<void>> {
    if (cmd.auditReason.trim().length < 3) {
      return err(
        new DomainError(
          'AUDIT_REASON_REQUIRED',
          'Break-glass audit reason (min 3 chars) is required for force-unpair.',
          400,
        ),
      );
    }

    const hasValidHash =
      typeof cmd.recoveryBundleSha256 === 'string' &&
      SHA256_HEX_RE.test(cmd.recoveryBundleSha256.trim());
    if (!hasValidHash && cmd.noOfflineOrdersConfirmed !== true) {
      return err(
        new DomainError(
          'RECOVERY_BUNDLE_REQUIRED',
          'Provide a valid SHA-256 hash of the exported offline recovery bundle or confirm zero unsynced offline orders.',
          400,
        ),
      );
    }

    const baseline = await this.directory.loadTerminalBaseline(cmd.deviceId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.deviceId,
      PosTerminalAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(new DomainError('DEVICE_NOT_FOUND', 'POS terminal not found.', 404));
    }

    const snap = aggregate.snapshot;
    const brandAccess = this.authz.assertBrandAccess(snap.brandId, 'pos:terminal:force-unpair');
    if (!brandAccess.ok) {
      const branchAccess = this.authz.assertBranchAccess(
        snap.branchId,
        'pos:terminal:force-unpair',
      );
      if (!branchAccess.ok) return branchAccess;
    }

    const unpairRes = aggregate.unpairAndSoftDelete(this.request.actorId, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: snap.brandId,
    });
    if (!unpairRes.ok) return unpairRes;

    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
