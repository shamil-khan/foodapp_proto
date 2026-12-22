import type Decimal from 'decimal.js';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { roundMoney } from '@/core/domain/money';
import { ok, type Result } from '@/core/domain/result';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import {
  type LoyaltyLookupAdapter,
  resolveWalletStreamId,
} from '@/loyalty/infrastructure/loyalty-lookup-adapter';

export interface RedeemMerchantPointsOffsetResultDto {
  readonly pointsRedeemed: number;
  readonly offset: Decimal;
}

export interface RedeemMerchantPointsForFeeOffsetCommand
  extends Command<RedeemMerchantPointsOffsetResultDto> {
  readonly brandId: string;
  readonly settlementId: string;
  readonly maxOffset: Decimal;
  readonly actorId: string;
}

// Redeems merchant loyalty points to offset B2B cash commission receivables on settlement
export class RedeemMerchantPointsForFeeOffsetCommandHandler
  implements
    CommandHandler<RedeemMerchantPointsForFeeOffsetCommand, RedeemMerchantPointsOffsetResultDto>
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

  async execute(
    cmd: RedeemMerchantPointsForFeeOffsetCommand,
  ): Promise<Result<RedeemMerchantPointsOffsetResultDto>> {
    const policy = await this.lookup.getProgramPolicy('PLATFORM', null);
    if (policy.status !== 'ACTIVE' || cmd.maxOffset.lte(0)) {
      return ok({
        pointsRedeemed: 0,
        offset: roundMoney(0),
      });
    }

    const walletParams = {
      holderType: 'MERCHANT' as const,
      holderId: cmd.brandId,
      issuerScope: 'PLATFORM' as const,
      issuerBrandId: null,
    };
    const streamId = resolveWalletStreamId(walletParams);
    const baseline = await this.lookup.loadEventSourceBaseline(walletParams);
    const wallet =
      (await this.rehydrator.rehydrate(streamId, LoyaltyWalletAggregate.empty, baseline)) ??
      LoyaltyWalletAggregate.fromSnapshot(streamId, baseline);

    if (wallet.snapshot.availablePoints <= 0) {
      return ok({
        pointsRedeemed: 0,
        offset: roundMoney(0),
      });
    }

    const maxPointsNeeded = cmd.maxOffset.div(policy.currencyPerPoint).floor().toNumber();
    const pointsToRedeem = Math.min(wallet.snapshot.availablePoints, maxPointsNeeded);
    if (pointsToRedeem <= 0) {
      return ok({
        pointsRedeemed: 0,
        offset: roundMoney(0),
      });
    }

    const ledgerUserId = await this.lookup.resolveLedgerUserId(cmd.actorId);
    const redeemRes = wallet.redeemAvailablePoints(
      {
        userId: ledgerUserId,
        pointsToRedeem,
        sourceType: 'B2B_SETTLEMENT_OFFSET',
        auditReason: `Applied to MerchantSettlement ${cmd.settlementId}`,
      },
      {
        actorId: cmd.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!redeemRes.ok) {
      return ok({
        pointsRedeemed: 0,
        offset: roundMoney(0),
      });
    }

    await this.committer.commit(wallet);

    const offset = roundMoney(policy.currencyPerPoint.mul(pointsToRedeem));
    return ok({
      pointsRedeemed: pointsToRedeem,
      offset,
    });
  }
}
