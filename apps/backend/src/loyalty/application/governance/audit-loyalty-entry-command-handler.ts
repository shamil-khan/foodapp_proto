import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import {
  type LoyaltyLookupAdapter,
  resolveWalletStreamId,
} from '@/loyalty/infrastructure/loyalty-lookup-adapter';

export interface AuditLoyaltyEntryCommand extends Command<void> {
  readonly entryId: string;
  readonly action: 'HOLD' | 'APPROVE' | 'REVOKE';
  readonly reason: string;
}

// Rehydrates LoyaltyWalletAggregate on canonical stream ID, applies compliance audit action, and commits events
export class AuditLoyaltyEntryCommandHandler
  implements CommandHandler<AuditLoyaltyEntryCommand, void>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: LoyaltyLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: LoyaltyLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: AuditLoyaltyEntryCommand): Promise<Result<void>> {
    // Only platform administrators may place audit holds, approve, or revoke points
    if (!this.authz.isPlatformAdmin()) {
      return err(
        new DomainError('FORBIDDEN', 'Platform admin required for loyalty audit actions.', 403),
      );
    }

    // Load target ledger entry and v0 wallet baseline state
    const loaded = await this.lookup.findAuditEntryWithWalletState(cmd.entryId);
    if (!loaded) {
      return err(new DomainError('ENTRY_NOT_FOUND', 'Loyalty ledger entry not found.', 404));
    }

    const { entry, walletState } = loaded;
    const streamId = resolveWalletStreamId({
      holderType: entry.holderType,
      holderId: entry.holderId,
      issuerScope: entry.issuerScope,
      issuerBrandId: entry.issuerBrandId,
    });
    const wallet =
      (await this.rehydrator.rehydrate(streamId, LoyaltyWalletAggregate.empty, walletState)) ??
      LoyaltyWalletAggregate.fromSnapshot(streamId, walletState);

    const meta = {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: entry.issuerBrandId ?? undefined,
    };

    // Perform domain transition on LoyaltyWalletAggregate before committing
    if (cmd.action === 'REVOKE') {
      const revokeRes = wallet.revokePoints(
        entry.id,
        Math.abs(entry.pointsDelta),
        cmd.reason,
        meta,
        {
          userId: entry.userId,
          orderId: entry.orderId,
        },
      );
      if (!revokeRes.ok) return revokeRes;
    } else {
      const nextStatus = cmd.action === 'HOLD' ? 'AUDIT_HOLD' : 'AVAILABLE';
      const statusRes = wallet.updateEntryAuditStatus(entry.id, nextStatus, cmd.reason, meta);
      if (!statusRes.ok) return statusRes;
    }

    await this.committer.commit(wallet);
    return ok(undefined);
  }
}
