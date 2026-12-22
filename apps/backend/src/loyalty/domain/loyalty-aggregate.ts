import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  LoyaltyHolderType,
  LoyaltyIssuerScope,
  LoyaltyProgramStatus,
  PointsAccruedPendingPayload,
  PointsAuditStatusChangedPayload,
  PointsHeldPayload,
  PointsRedeemedPayload,
  PointsReleasedPayload,
  PointsRevokedPayload,
} from '@/loyalty/domain/loyalty-events';

// Internal invariant state for a customer or merchant loyalty wallet
export interface LoyaltyWalletState {
  holderType: LoyaltyHolderType;
  holderId: string;
  issuerScope: LoyaltyIssuerScope;
  issuerBrandId: string | null;
  availablePoints: number;
  heldPoints: number;
  pendingMaturationPoints: number;
}

const INITIAL_WALLET_STATE: LoyaltyWalletState = {
  holderType: 'CUSTOMER',
  holderId: '',
  issuerScope: 'PLATFORM',
  issuerBrandId: null,
  availablePoints: 0,
  heldPoints: 0,
  pendingMaturationPoints: 0,
};

/**
 * Event-sourced Aggregate Root governing customer and merchant point balances,
 * checkout holds, maturation accrual, compliance audit holds, and revocations.
 */
export class LoyaltyWalletAggregate extends AggregateRoot<LoyaltyWalletState> {
  private constructor(
    id: string,
    state: LoyaltyWalletState = structuredClone(INITIAL_WALLET_STATE),
  ) {
    super(id, 'LoyaltyWalletAggregate', state);
  }

  // Reconstitutes an empty wallet aggregate shell before replaying mementos and events
  public static empty(id: string): LoyaltyWalletAggregate {
    return new LoyaltyWalletAggregate(id);
  }

  // Reconstitutes a wallet aggregate from a computed ledger snapshot
  public static fromSnapshot(id: string, state: LoyaltyWalletState): LoyaltyWalletAggregate {
    return new LoyaltyWalletAggregate(id, state);
  }

  // Validates program availability and available balance before placing a checkout redemption hold
  public holdForCheckout(
    params: {
      userId?: string;
      orderId: string;
      pointsToHold: number;
      programStatus: LoyaltyProgramStatus;
      allowLoyaltyRedeem: boolean;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (!params.allowLoyaltyRedeem) {
      return err(
        new DomainError(
          'PROMO_BLOCKS_REDEEM',
          'Applied promotion excludes loyalty redemption.',
          400,
        ),
      );
    }
    if (params.programStatus !== 'ACTIVE') {
      return err(
        new DomainError(
          'LOYALTY_PROGRAM_UNAVAILABLE',
          `Loyalty redemption blocked while program status is ${params.programStatus}.`,
          403,
        ),
      );
    }
    if (params.pointsToHold <= 0 || !Number.isInteger(params.pointsToHold)) {
      return err(
        new DomainError('INVALID_POINTS', 'Points to hold must be a positive integer.', 400),
      );
    }
    if (this.state.availablePoints < params.pointsToHold) {
      return err(
        new DomainError(
          'INSUFFICIENT_POINTS',
          `Available balance (${this.state.availablePoints}) is less than ${params.pointsToHold} points.`,
          400,
        ),
      );
    }

    this.raiseEvent<PointsHeldPayload>(
      'PointsHeld',
      {
        userId: params.userId ?? this.state.holderId,
        holderType: this.state.holderType,
        holderId: this.state.holderId,
        issuerScope: this.state.issuerScope,
        issuerBrandId: this.state.issuerBrandId,
        orderId: params.orderId,
        pointsHeld: params.pointsToHold,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Commits held points permanently when an order settles
  public commitHeldPoints(
    orderId: string,
    pointsHeld: number,
    metadata: EventMetadata,
    userId?: string,
  ): Result<void> {
    if (pointsHeld <= 0) return ok(undefined);
    this.raiseEvent<PointsRedeemedPayload>(
      'PointsRedeemed',
      {
        userId: userId ?? this.state.holderId,
        holderType: this.state.holderType,
        holderId: this.state.holderId,
        issuerScope: this.state.issuerScope,
        issuerBrandId: this.state.issuerBrandId,
        orderId,
        pointsRedeemed: pointsHeld,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Redeems available B2B merchant wallet points directly against a settlement fee offset
  public redeemAvailablePoints(
    params: {
      readonly userId: string;
      readonly pointsToRedeem: number;
      readonly sourceType: string;
      readonly auditReason: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (params.pointsToRedeem <= 0 || !Number.isInteger(params.pointsToRedeem)) {
      return err(
        new DomainError('INVALID_POINTS', 'Points to redeem must be a positive integer.', 400),
      );
    }
    if (this.state.availablePoints < params.pointsToRedeem) {
      return err(
        new DomainError(
          'INSUFFICIENT_POINTS',
          `Available balance (${this.state.availablePoints}) is less than ${params.pointsToRedeem} points.`,
          400,
        ),
      );
    }

    this.raiseEvent<PointsRedeemedPayload>(
      'PointsRedeemed',
      {
        userId: params.userId,
        holderType: this.state.holderType,
        holderId: this.state.holderId,
        issuerScope: this.state.issuerScope,
        issuerBrandId: this.state.issuerBrandId,
        orderId: null,
        pointsRedeemed: params.pointsToRedeem,
        sourceType: params.sourceType,
        auditReason: params.auditReason,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Releases held points back to available balance when an order cancels or fails
  public releaseHeldPoints(
    orderId: string,
    pointsHeld: number,
    reason: string,
    metadata: EventMetadata,
    userId?: string,
  ): Result<void> {
    if (pointsHeld <= 0) return ok(undefined);
    this.raiseEvent<PointsReleasedPayload>(
      'PointsReleased',
      {
        userId: userId ?? this.state.holderId,
        holderId: this.state.holderId,
        orderId,
        pointsReleased: pointsHeld,
        reason,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Accrues newly earned points into PENDING_MATURATION state until maturation date
  public accruePendingPoints(
    params: {
      userId?: string;
      orderId: string | null;
      sourceType: string;
      pointsEarned: number;
      maturesAt: Date;
      expiresAt: Date;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (params.pointsEarned <= 0) return ok(undefined);
    this.raiseEvent<PointsAccruedPendingPayload>(
      'PointsAccruedPending',
      {
        userId: params.userId ?? this.state.holderId,
        holderType: this.state.holderType,
        holderId: this.state.holderId,
        issuerScope: this.state.issuerScope,
        issuerBrandId: this.state.issuerBrandId,
        orderId: params.orderId,
        sourceType: params.sourceType,
        pointsEarned: params.pointsEarned,
        maturesAt: params.maturesAt.toISOString(),
        expiresAt: params.expiresAt.toISOString(),
      },
      metadata,
    );
    return ok(undefined);
  }

  // Places AUDIT_HOLD or approves an entry back to AVAILABLE after compliance review
  public updateEntryAuditStatus(
    entryId: string,
    nextStatus: 'AUDIT_HOLD' | 'AVAILABLE',
    auditReason: string,
    metadata: EventMetadata,
  ): Result<void> {
    const cleanReason = auditReason.trim();
    if (cleanReason.length < 3) {
      return err(
        new DomainError('INVALID_AUDIT_REASON', 'Audit reason must be at least 3 characters.', 400),
      );
    }

    this.raiseEvent<PointsAuditStatusChangedPayload>(
      'PointsAuditStatusChanged',
      {
        holderId: this.state.holderId,
        entryId,
        nextStatus,
        auditReason: cleanReason,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Appends a REVOKED clawback event (explicitly permits negative balances if points were already spent)
  public revokePoints(
    referenceEntryId: string,
    pointsToRevoke: number,
    auditReason: string,
    metadata: EventMetadata,
    entryContext?: {
      readonly userId: string;
      readonly orderId: string | null;
    },
  ): Result<void> {
    if (pointsToRevoke <= 0) {
      return err(new DomainError('INVALID_POINTS', 'Points to revoke must be positive.', 400));
    }

    this.raiseEvent<PointsRevokedPayload>(
      'PointsRevoked',
      {
        userId: entryContext?.userId ?? this.state.holderId,
        holderType: this.state.holderType,
        holderId: this.state.holderId,
        orderId: entryContext?.orderId ?? null,
        issuerScope: this.state.issuerScope,
        issuerBrandId: this.state.issuerBrandId,
        referenceEntryId,
        pointsRevoked: pointsToRevoke,
        auditReason: auditReason.trim(),
      },
      metadata,
    );
    return ok(undefined);
  }

  // Captures a memento snapshot every 10 wallet transitions
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 10 === 0;
  }

  // Deterministic event-sourcing state reducer
  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'PointsHeld': {
        const p = event.payload as PointsHeldPayload;
        this.state.availablePoints -= p.pointsHeld;
        this.state.heldPoints += p.pointsHeld;
        break;
      }
      case 'PointsRedeemed': {
        const p = event.payload as PointsRedeemedPayload;
        if (p.orderId) {
          this.state.heldPoints = Math.max(0, this.state.heldPoints - p.pointsRedeemed);
        } else {
          this.state.availablePoints -= p.pointsRedeemed;
        }
        break;
      }
      case 'PointsReleased': {
        const p = event.payload as PointsReleasedPayload;
        this.state.heldPoints = Math.max(0, this.state.heldPoints - p.pointsReleased);
        this.state.availablePoints += p.pointsReleased;
        break;
      }
      case 'PointsAccruedPending': {
        const p = event.payload as PointsAccruedPendingPayload;
        this.state.pendingMaturationPoints += p.pointsEarned;
        break;
      }
      case 'PointsRevoked': {
        const p = event.payload as PointsRevokedPayload;
        this.state.availablePoints -= p.pointsRevoked;
        break;
      }
      case 'PointsAuditStatusChanged':
        break;
    }
  }

  public get snapshot(): Readonly<LoyaltyWalletState> {
    return this.state;
  }
}
