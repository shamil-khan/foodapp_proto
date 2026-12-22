import type Decimal from 'decimal.js';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import type { LoyaltyHolderType, LoyaltyIssuerScope } from '@/loyalty/domain/loyalty-events';
import {
  type LoyaltyLookupAdapter,
  resolveWalletStreamId,
} from '@/loyalty/infrastructure/loyalty-lookup-adapter';

const DAY_MS = 86_400_000;

export interface SettleOrderLoyaltyCommand extends Command<void> {
  readonly orderId: string;
  readonly userId: string;
  readonly brandId: string;
  readonly netFoodSubtotal: Decimal;
  readonly allowLoyaltyEarn: boolean;
  readonly actorId: string;
}

// Commits held checkout points and accrues pending maturation points upon order billing settlement
export class SettleOrderLoyaltyCommandHandler
  implements CommandHandler<SettleOrderLoyaltyCommand, void>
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

  private async loadOrCreateWallet(params: {
    readonly holderType: LoyaltyHolderType;
    readonly holderId: string;
    readonly issuerScope: LoyaltyIssuerScope;
    readonly issuerBrandId: string | null;
  }): Promise<LoyaltyWalletAggregate> {
    const streamId = resolveWalletStreamId(params);
    const baseline = await this.lookup.loadEventSourceBaseline(params);
    return (
      (await this.rehydrator.rehydrate(streamId, LoyaltyWalletAggregate.empty, baseline)) ??
      LoyaltyWalletAggregate.fromSnapshot(streamId, baseline)
    );
  }

  async execute(cmd: SettleOrderLoyaltyCommand): Promise<Result<void>> {
    const policy = cmd.allowLoyaltyEarn
      ? await this.lookup.getProgramPolicy('PLATFORM', null)
      : null;
    const heldSummary = await this.lookup.findHeldPointsForOrder(cmd.orderId, cmd.userId);

    const meta = {
      actorId: cmd.actorId,
      brandId: cmd.brandId,
    };

    if (heldSummary && heldSummary.pointsHeld > 0) {
      const heldWallet = await this.loadOrCreateWallet({
        holderType: 'CUSTOMER',
        holderId: cmd.userId,
        issuerScope: heldSummary.issuerScope,
        issuerBrandId: heldSummary.issuerBrandId,
      });
      heldWallet.commitHeldPoints(cmd.orderId, heldSummary.pointsHeld, meta, cmd.userId);
      await this.committer.commit(heldWallet);
    }

    if (policy && cmd.allowLoyaltyEarn && cmd.netFoodSubtotal.gt(0) && policy.status !== 'FROZEN') {
      const pointsEarned = policy.pointsPerCurrencyUnit.mul(cmd.netFoodSubtotal).floor().toNumber();
      if (pointsEarned > 0) {
        const earnWallet = await this.loadOrCreateWallet({
          holderType: 'CUSTOMER',
          holderId: cmd.userId,
          issuerScope: 'PLATFORM',
          issuerBrandId: null,
        });
        const now = new Date();
        const maturesAt = new Date(now.getTime() + policy.maturationDays * DAY_MS);
        const expiresAt = new Date(maturesAt.getTime() + policy.expiryDays * DAY_MS);

        earnWallet.accruePendingPoints(
          {
            userId: cmd.userId,
            orderId: cmd.orderId,
            sourceType: 'ORDER_EARN',
            pointsEarned,
            maturesAt,
            expiresAt,
          },
          meta,
        );
        await this.committer.commit(earnWallet);
      }
    }

    return ok(undefined);
  }
}
