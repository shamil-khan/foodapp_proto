import type Decimal from 'decimal.js';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { roundMoney } from '@/core/domain/money';
import { ok, type Result } from '@/core/domain/result';
import { LoyaltyWalletAggregate } from '@/loyalty/domain/loyalty-aggregate';
import type { LoyaltyIssuerScope } from '@/loyalty/domain/loyalty-events';
import {
  type LoyaltyLookupAdapter,
  resolveWalletStreamId,
} from '@/loyalty/infrastructure/loyalty-lookup-adapter';

export interface HeldPointsQuoteDto {
  readonly pointsHeld: number;
  readonly discount: Decimal;
  readonly issuerScope: LoyaltyIssuerScope;
}

export interface HoldCheckoutPointsCommand extends Command<HeldPointsQuoteDto> {
  readonly userId: string;
  readonly brandId: string;
  readonly orderId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly pointsToHold: number;
  readonly allowLoyaltyRedeem: boolean;
  readonly actorId: string;
}

// Rehydrates LoyaltyWalletAggregate, validates checkout hold rules, and commits PointsHeld
export class HoldCheckoutPointsCommandHandler
  implements CommandHandler<HoldCheckoutPointsCommand, HeldPointsQuoteDto>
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

  async execute(cmd: HoldCheckoutPointsCommand): Promise<Result<HeldPointsQuoteDto>> {
    const issuerBrandId = cmd.issuerScope === 'MERCHANT' ? cmd.brandId : null;
    const policy = await this.lookup.getProgramPolicy(cmd.issuerScope, issuerBrandId);
    const walletParams = {
      holderType: 'CUSTOMER' as const,
      holderId: cmd.userId,
      issuerScope: cmd.issuerScope,
      issuerBrandId,
    };
    const streamId = resolveWalletStreamId(walletParams);
    const baseline = await this.lookup.loadEventSourceBaseline(walletParams);
    const wallet =
      (await this.rehydrator.rehydrate(streamId, LoyaltyWalletAggregate.empty, baseline)) ??
      LoyaltyWalletAggregate.fromSnapshot(streamId, baseline);

    const holdRes = wallet.holdForCheckout(
      {
        userId: cmd.userId,
        orderId: cmd.orderId,
        pointsToHold: cmd.pointsToHold,
        programStatus: policy.status,
        allowLoyaltyRedeem: cmd.allowLoyaltyRedeem,
      },
      {
        actorId: cmd.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!holdRes.ok) return holdRes;

    await this.committer.commit(wallet);

    const discount = roundMoney(policy.currencyPerPoint.mul(cmd.pointsToHold));
    return ok({
      pointsHeld: cmd.pointsToHold,
      discount,
      issuerScope: cmd.issuerScope,
    });
  }
}
