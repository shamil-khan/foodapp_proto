import type { MenuPricingPolicyMode } from '@foodapp/db';
import type {
  BranchMenuUpdatedPayload,
  BrandMenuUpdatedPayload,
} from '@/catalog/domain/catalog-events';
import {
  DEFAULT_PRICING_POLICY,
  type PricingPolicyConfig,
} from '@/catalog/domain/pricing-workflow';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface PricingPolicyAggregateState extends PricingPolicyConfig {
  id: string;
  brandId: string;
  branchId: string | null;
}

const INITIAL_POLICY_STATE: PricingPolicyAggregateState = {
  id: '',
  brandId: '',
  branchId: null,
  ...DEFAULT_PRICING_POLICY,
};

type PricingPolicyDelta = Omit<PricingPolicyAggregateState, 'id'>;

/**
 * DDD Aggregate Root governing brand-level and branch-level pricing workflows.
 * Applies policy configuration inside `apply(event)` while emitting clean `BrandMenuUpdated`
 * or `BranchMenuUpdated` integration payloads without leaking internal state deltas.
 */
export class PricingPolicyAggregate extends AggregateRoot<PricingPolicyAggregateState> {
  private pendingDelta: PricingPolicyDelta | null = null;

  private constructor(
    id: string,
    state: PricingPolicyAggregateState = structuredClone(INITIAL_POLICY_STATE),
  ) {
    super(id, 'PricingPolicyAggregate', state);
  }

  public static fromState(
    id: string,
    state: PricingPolicyAggregateState,
    version: number,
  ): PricingPolicyAggregate {
    const agg = new PricingPolicyAggregate(id, structuredClone(state));
    agg._version = version;
    return agg;
  }

  public static createOrConfigure(
    id: string,
    params: {
      readonly brandId: string;
      readonly branchId?: string | null;
      readonly menuPricingMode: MenuPricingPolicyMode;
      readonly maxDirectPriceDeltaPercent: number;
      readonly allowBranchLocalItems: boolean;
      readonly maxDirectOrderDiscountPercent: number;
      readonly allowFullCompWaiveOff: boolean;
      readonly requireReasonForCompOrDiscount: boolean;
      readonly maxDirectRefundAmount: number;
    },
    version: number,
    metadata: EventMetadata,
  ): Result<PricingPolicyAggregate> {
    if (
      params.maxDirectPriceDeltaPercent < 0 ||
      params.maxDirectPriceDeltaPercent > 100 ||
      params.maxDirectOrderDiscountPercent < 0 ||
      params.maxDirectOrderDiscountPercent > 100
    ) {
      return err(
        new DomainError(
          'INVALID_POLICY_PERCENTAGE',
          'Pricing policy percentages must be between 0 and 100.',
          400,
        ),
      );
    }
    if (params.maxDirectRefundAmount < 0) {
      return err(
        new DomainError(
          'INVALID_REFUND_CAP',
          'Maximum direct refund amount cannot be negative.',
          400,
        ),
      );
    }

    const branchId = params.branchId ?? null;
    const agg = new PricingPolicyAggregate(id);
    agg._version = version;

    agg.pendingDelta = {
      brandId: params.brandId,
      branchId,
      menuPricingMode: params.menuPricingMode,
      maxDirectPriceDeltaPercent: Number(params.maxDirectPriceDeltaPercent.toFixed(2)),
      allowBranchLocalItems: params.allowBranchLocalItems,
      maxDirectOrderDiscountPercent: Number(params.maxDirectOrderDiscountPercent.toFixed(2)),
      allowFullCompWaiveOff: params.allowFullCompWaiveOff,
      requireReasonForCompOrDiscount: params.requireReasonForCompOrDiscount,
      maxDirectRefundAmount: Number(params.maxDirectRefundAmount.toFixed(2)),
    };

    if (branchId) {
      agg.raiseEvent<BranchMenuUpdatedPayload>(
        'BranchMenuUpdated',
        {
          branchId,
          brandId: params.brandId,
        },
        {
          ...metadata,
          brandId: params.brandId,
        },
      );
    } else {
      agg.raiseEvent<BrandMenuUpdatedPayload>(
        'BrandMenuUpdated',
        {
          brandId: params.brandId,
        },
        {
          ...metadata,
          brandId: params.brandId,
        },
      );
    }

    return ok(agg);
  }

  protected apply(_event: DomainEvent<unknown>): void {
    const delta = this.pendingDelta;
    this.pendingDelta = null;
    if (!delta) return;

    this.state.id = this.id;
    Object.assign(this.state, delta);
  }

  public get snapshot(): Readonly<PricingPolicyAggregateState> {
    return this.state;
  }
}
