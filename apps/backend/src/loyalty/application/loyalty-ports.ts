import type { DbExecutor } from '@foodapp/db';
import type Decimal from 'decimal.js';
import type { Result } from '@/core/domain/result';
import type { LoyaltyIssuerScope } from '@/loyalty/domain/loyalty-events';

export interface ClockPort {
  now(): Date;
}

export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }
}

export interface HoldCheckoutPointsInput {
  readonly userId: string;
  readonly brandId: string;
  readonly orderId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly pointsToHold: number;
  readonly allowLoyaltyRedeem: boolean;
}

export interface HeldPointsQuote {
  readonly pointsHeld: number;
  readonly discount: Decimal;
  readonly issuerScope: LoyaltyIssuerScope;
}

/**
 * Hexagonal port exposed by `loyalty` to `orders` and `billing` so cross-context
 * holds, settlement commits, and B2B merchant fee offsets never touch raw tables.
 */

export interface LoyaltySettlementPort {
  holdCheckoutPoints(
    input: HoldCheckoutPointsInput,
    actorId: string,
    tx?: DbExecutor,
  ): Promise<Result<HeldPointsQuote>>;
  releaseCheckoutHold(
    orderId: string,
    userId: string,
    reason: string,
    actorId: string,
    tx?: DbExecutor,
  ): Promise<void>;
  settleOrderLoyalty(params: {
    readonly orderId: string;
    readonly userId: string;
    readonly brandId: string;
    readonly netFoodSubtotal: Decimal;
    readonly allowLoyaltyEarn: boolean;
    readonly actorId: string;
    readonly tx?: DbExecutor;
  }): Promise<void>;
  redeemMerchantPointsForFeeOffset(params: {
    readonly brandId: string;
    readonly settlementId: string;
    readonly maxOffset: Decimal;
    readonly actorId: string;
    readonly tx?: DbExecutor;
  }): Promise<{
    readonly pointsRedeemed: number;
    readonly offset: Decimal;
  }>;
}
