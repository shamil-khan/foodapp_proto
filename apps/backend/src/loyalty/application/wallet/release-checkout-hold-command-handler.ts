import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import {
  type LoyaltyLookupAdapter,
  resolveWalletStreamId,
} from '@/loyalty/infrastructure/loyalty-lookup-adapter';

export interface ReleaseCheckoutHoldCommand extends Command<void> {
  readonly orderId: string;
  readonly userId: string;
  readonly reason: string;
  readonly actorId: string;
}

// Rehydrates customer wallet on the hold's exact issuer scope and releases held points back to available
export class ReleaseCheckoutHoldCommandHandler
  implements CommandHandler<ReleaseCheckoutHoldCommand, void>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: LoyaltyLookupAdapter;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: LoyaltyLookupAdapter,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
  }

  async execute(cmd: ReleaseCheckoutHoldCommand): Promise<Result<void>> {
    const heldSummary = await this.lookup.findHeldPointsForOrder(cmd.orderId, cmd.userId);
    if (!heldSummary || heldSummary.pointsHeld <= 0) {
      return ok(undefined);
    }

    const walletParams = {
      holderType: 'CUSTOMER' as const,
      holderId: cmd.userId,
      issuerScope: heldSummary.issuerScope,
      issuerBrandId: heldSummary.issuerBrandId,
    };
    const streamId = resolveWalletStreamId(walletParams);
    const baseline = await this.lookup.loadEventSourceBaseline(walletParams);
    const wallet =
      (await this.rehydrator.rehydrate(streamId, LoyaltyWalletAggregate.empty, baseline)) ??
      LoyaltyWalletAggregate.fromSnapshot(streamId, baseline);

    const relRes = wallet.releaseHeldPoints(
      cmd.orderId,
      heldSummary.pointsHeld,
      cmd.reason,
      {
        actorId: cmd.actorId,
        brandId: heldSummary.issuerBrandId ?? undefined,
      },
      cmd.userId,
    );
    if (!relRes.ok) return relRes;

    await this.committer.commit(wallet);
    return ok(undefined);
  }
}
