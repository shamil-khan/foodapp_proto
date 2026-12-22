import type { PricingPolicyUpsertedPayload } from '@/catalog/domain/catalog-events';
import {
  DEFAULT_PRICING_POLICY,
  type PricingPolicyConfig,
} from '@/catalog/domain/pricing-workflow';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { ok, type Result } from '@/core/domain/result';

export interface PricingPolicyAggregateState {
  brandId: string;
  branchId: string | null;
  config: PricingPolicyConfig;
  isNew: boolean;
}

const INITIAL_POLICY_STATE: PricingPolicyAggregateState = {
  brandId: '',
  branchId: null,
  config: DEFAULT_PRICING_POLICY,
  isNew: true,
};

// Event-sourced Aggregate Root governing brand and branch pricing governance rules
export class PricingPolicyAggregate extends AggregateRoot<PricingPolicyAggregateState> {
  private constructor(
    id: string,
    state: PricingPolicyAggregateState = structuredClone(INITIAL_POLICY_STATE),
  ) {
    super(id, 'PricingPolicyAggregate', state);
  }

  public static empty(id: string): PricingPolicyAggregate {
    return new PricingPolicyAggregate(id);
  }

  public static fromSnapshot(
    id: string,
    state: PricingPolicyAggregateState,
    version: number,
  ): PricingPolicyAggregate {
    const agg = new PricingPolicyAggregate(id, structuredClone(state));
    agg._version = version;
    return agg;
  }

  public upsert(
    params: {
      readonly brandId: string;
      readonly branchId: string | null;
      readonly config: PricingPolicyConfig;
      readonly isNew: boolean;
    },
    metadata: EventMetadata,
  ): Result<void> {
    this.raiseEvent<PricingPolicyUpsertedPayload>(
      'PricingPolicyUpserted',
      {
        policyId: this.id,
        brandId: params.brandId,
        branchId: params.branchId,
        menuPricingMode: params.config.menuPricingMode,
        maxDirectPriceDeltaPercent: params.config.maxDirectPriceDeltaPercent,
        allowBranchLocalItems: params.config.allowBranchLocalItems,
        maxDirectOrderDiscountPercent: params.config.maxDirectOrderDiscountPercent,
        allowFullCompWaiveOff: params.config.allowFullCompWaiveOff,
        requireReasonForCompOrDiscount: params.config.requireReasonForCompOrDiscount,
        maxDirectRefundAmount: params.config.maxDirectRefundAmount,
        isNew: params.isNew,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'PricingPolicyUpserted') {
      const p = event.payload as PricingPolicyUpsertedPayload;
      this.state.brandId = p.brandId;
      this.state.branchId = p.branchId;
      this.state.isNew = p.isNew;
      this.state.config = {
        menuPricingMode: p.menuPricingMode,
        maxDirectPriceDeltaPercent: p.maxDirectPriceDeltaPercent,
        allowBranchLocalItems: p.allowBranchLocalItems,
        maxDirectOrderDiscountPercent: p.maxDirectOrderDiscountPercent,
        allowFullCompWaiveOff: p.allowFullCompWaiveOff,
        requireReasonForCompOrDiscount: p.requireReasonForCompOrDiscount,
        maxDirectRefundAmount: p.maxDirectRefundAmount,
      };
    }
  }

  public get snapshot(): Readonly<PricingPolicyAggregateState> {
    return this.state;
  }

  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
