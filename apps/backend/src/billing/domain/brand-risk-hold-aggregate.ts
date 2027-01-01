import * as crypto from 'node:crypto';
import type {
  BrandRiskHoldPlacedPayload,
  BrandRiskHoldStatusUpdatedPayload,
} from '@/billing/domain/billing-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { formatMoney, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  RiskHoldCategory,
  RiskHoldScope,
  RiskHoldSeverity,
  RiskHoldStatus,
} from '@/core/domain/shared-types';

export interface BrandRiskHoldState {
  id: string;
  brandId: string;
  caseReference: string;
  caseCategory: RiskHoldCategory;
  severity: RiskHoldSeverity;
  holdScope: RiskHoldScope;
  status: RiskHoldStatus;
  title: string;
  merchantVisibleReason: string;
  heldAmountAtStart: string;
  currencyCode: string;
  holdStartedAt: string;
  holdExpiresAt: string;
}

const INITIAL_RISK_HOLD_STATE: BrandRiskHoldState = {
  id: '',
  brandId: '',
  caseReference: '',
  caseCategory: 'PLATFORM_LOOPHOLE_ABUSE',
  severity: 'MEDIUM',
  holdScope: 'PAYOUTS_ONLY',
  status: 'ACTIVE_HOLD',
  title: '',
  merchantVisibleReason: '',
  heldAmountAtStart: '0.00',
  currencyCode: 'GBP',
  holdStartedAt: new Date(0).toISOString(),
  holdExpiresAt: new Date(0).toISOString(),
};

// Event-sourced Aggregate Root governing multi-incident brand risk holds (loophole abuse vs malicious fraud)
export class BrandRiskHoldAggregate extends AggregateRoot<BrandRiskHoldState> {
  private constructor(
    id: string,
    state: BrandRiskHoldState = structuredClone(INITIAL_RISK_HOLD_STATE),
  ) {
    super(id, 'BrandRiskHoldAggregate', state);
  }

  public static empty(id: string): BrandRiskHoldAggregate {
    return new BrandRiskHoldAggregate(id);
  }

  public static fromSnapshot(id: string, state: BrandRiskHoldState): BrandRiskHoldAggregate {
    return new BrandRiskHoldAggregate(id, structuredClone(state));
  }

  public static placeHold(
    holdId: string,
    params: {
      readonly brandId: string;
      readonly caseCategory: RiskHoldCategory;
      readonly severity: RiskHoldSeverity;
      readonly holdScope: RiskHoldScope;
      readonly title: string;
      readonly merchantVisibleReason: string;
      readonly internalInvestigationNotes?: string | null;
      readonly heldAmountAtStart: string;
      readonly currencyCode: string;
      readonly payoutHoldMaxDays: number;
      readonly placedByUserId: string;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<BrandRiskHoldAggregate> {
    if (params.title.trim().length < 3 || params.merchantVisibleReason.trim().length < 5) {
      return err(
        new DomainError(
          'INVALID_RISK_HOLD',
          'Risk hold title and merchant-visible reason are required.',
          400,
        ),
      );
    }

    const now = params.now ?? new Date();
    const maxDays = Math.max(1, params.payoutHoldMaxDays);
    const holdExpiresAt = new Date(now.getTime() + maxDays * 86_400_000).toISOString();
    const caseReference = `HOLD-${now.getUTCFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const agg = new BrandRiskHoldAggregate(holdId);
    agg.raiseEvent<BrandRiskHoldPlacedPayload>(
      'BrandRiskHoldPlaced',
      {
        holdId,
        brandId: params.brandId,
        caseReference,
        caseCategory: params.caseCategory,
        severity: params.severity,
        holdScope: params.holdScope,
        title: params.title.trim(),
        merchantVisibleReason: params.merchantVisibleReason.trim(),
        internalInvestigationNotes: params.internalInvestigationNotes?.trim() || null,
        heldAmountAtStart: formatMoney(roundMoney(params.heldAmountAtStart)),
        currencyCode: params.currencyCode.trim().toUpperCase(),
        holdStartedAt: now.toISOString(),
        holdExpiresAt,
        placedByUserId: params.placedByUserId,
      },
      metadata,
    );
    return ok(agg);
  }

  public resolveHold(
    params: {
      readonly nextStatus: 'RESOLVED_CLEARED' | 'ESCALATED_DEACTIVATED';
      readonly resolutionOutcome: string;
      readonly resolvedByUserId: string;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.status === 'RESOLVED_CLEARED' || this.state.status === 'ESCALATED_DEACTIVATED') {
      return err(
        new DomainError('RISK_HOLD_CLOSED', 'This risk hold case has already been closed.', 409),
      );
    }
    const cleanOutcome = params.resolutionOutcome.trim();
    if (cleanOutcome.length < 3) {
      return err(
        new DomainError(
          'RESOLUTION_OUTCOME_REQUIRED',
          'Resolution outcome explanation is required.',
          400,
        ),
      );
    }

    this.raiseEvent<BrandRiskHoldStatusUpdatedPayload>(
      'BrandRiskHoldStatusUpdated',
      {
        holdId: this.id,
        brandId: this.state.brandId,
        nextStatus: params.nextStatus,
        resolutionOutcome: cleanOutcome,
        resolvedAt: (params.now ?? new Date()).toISOString(),
        resolvedByUserId: params.resolvedByUserId,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'BrandRiskHoldPlaced') {
      const p = event.payload as BrandRiskHoldPlacedPayload;
      this.state.id = p.holdId;
      this.state.brandId = p.brandId;
      this.state.caseReference = p.caseReference;
      this.state.caseCategory = p.caseCategory;
      this.state.severity = p.severity;
      this.state.holdScope = p.holdScope;
      this.state.status = 'ACTIVE_HOLD';
      this.state.title = p.title;
      this.state.merchantVisibleReason = p.merchantVisibleReason;
      this.state.heldAmountAtStart = p.heldAmountAtStart;
      this.state.currencyCode = p.currencyCode;
      this.state.holdStartedAt = p.holdStartedAt;
      this.state.holdExpiresAt = p.holdExpiresAt;
    } else if (event.eventType === 'BrandRiskHoldStatusUpdated') {
      const p = event.payload as BrandRiskHoldStatusUpdatedPayload;
      this.state.status = p.nextStatus;
    }
  }

  public get snapshot(): Readonly<BrandRiskHoldState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
