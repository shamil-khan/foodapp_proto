import type {
  RegionalBillingPlanUpsertedPayload,
  RegionalDiscountPolicyUpsertedPayload,
} from '@/billing/domain/billing-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { formatMoney, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BillingPricingModel, BrandType } from '@/core/domain/shared-types';

export interface RegionalBillingPolicyState {
  id: string;
  policyKind: 'PLAN' | 'DISCOUNT';
  countryCode: string;
  currencyCode: string;
  name: string;
}

const INITIAL_POLICY_STATE: RegionalBillingPolicyState = {
  id: '',
  policyKind: 'PLAN',
  countryCode: 'GB',
  currencyCode: 'GBP',
  name: '',
};

// Event-sourced Aggregate Root recording regional billing plan & discount policy updates in DomainEventStore
export class RegionalBillingPolicyAggregate extends AggregateRoot<RegionalBillingPolicyState> {
  private constructor(
    id: string,
    state: RegionalBillingPolicyState = structuredClone(INITIAL_POLICY_STATE),
  ) {
    super(id, 'RegionalBillingPolicyAggregate', state);
  }

  public static empty(id: string): RegionalBillingPolicyAggregate {
    return new RegionalBillingPolicyAggregate(id);
  }

  public recordPlanUpsert(
    params: {
      readonly isNew: boolean;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly brandType: BrandType;
      readonly planCode: string;
      readonly name: string;
      readonly description?: string | null;
      readonly pricingModel: BillingPricingModel;
      readonly monthlyBaseFee: string;
      readonly commissionRatePercent: string;
      readonly freeTurnoverShieldAmount: string;
      readonly includedModuleKeys: readonly string[];
      readonly sortOrder?: number;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (params.name.trim().length < 2 || params.planCode.trim().length < 2) {
      return err(
        new DomainError(
          'INVALID_PLAN_POLICY',
          'Plan code and display name must be at least 2 characters.',
          400,
        ),
      );
    }

    this.raiseEvent<RegionalBillingPlanUpsertedPayload>(
      'RegionalBillingPlanUpserted',
      {
        planId: this.id,
        isNew: params.isNew,
        countryCode: params.countryCode.trim().toUpperCase(),
        currencyCode: params.currencyCode.trim().toUpperCase(),
        brandType: params.brandType,
        planCode: params.planCode.trim().toUpperCase(),
        name: params.name.trim(),
        description: params.description?.trim() || null,
        pricingModel: params.pricingModel,
        monthlyBaseFee: formatMoney(roundMoney(params.monthlyBaseFee)),
        commissionRatePercent: formatMoney(roundMoney(params.commissionRatePercent)),
        freeTurnoverShieldAmount: formatMoney(roundMoney(params.freeTurnoverShieldAmount)),
        includedModuleKeysCsv: params.includedModuleKeys
          .map((m) => m.trim().toUpperCase())
          .join(','),
        sortOrder: params.sortOrder ?? 10,
      },
      metadata,
    );
    return ok(undefined);
  }

  public recordDiscountUpsert(
    params: {
      readonly isNew: boolean;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly name: string;
      readonly halfYearlyDiscountPercent: string;
      readonly yearlyDiscountPercent: string;
      readonly launchPromoPercent: string;
      readonly launchPromoMonths: number;
      readonly referralBonusPercent?: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (params.name.trim().length < 2) {
      return err(
        new DomainError(
          'INVALID_DISCOUNT_POLICY',
          'Discount policy name must be at least 2 characters.',
          400,
        ),
      );
    }

    this.raiseEvent<RegionalDiscountPolicyUpsertedPayload>(
      'RegionalDiscountPolicyUpserted',
      {
        discountPolicyId: this.id,
        isNew: params.isNew,
        countryCode: params.countryCode.trim().toUpperCase(),
        currencyCode: params.currencyCode.trim().toUpperCase(),
        name: params.name.trim(),
        halfYearlyDiscountPercent: formatMoney(roundMoney(params.halfYearlyDiscountPercent)),
        yearlyDiscountPercent: formatMoney(roundMoney(params.yearlyDiscountPercent)),
        launchPromoPercent: formatMoney(roundMoney(params.launchPromoPercent)),
        launchPromoMonths: Math.max(0, params.launchPromoMonths),
        referralBonusPercent: formatMoney(roundMoney(params.referralBonusPercent ?? '0.00')),
      },
      metadata,
    );
    return ok(undefined);
  }

  public static upsertPlan(
    planId: string,
    params: {
      readonly isNew: boolean;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly brandType: BrandType;
      readonly planCode: string;
      readonly name: string;
      readonly description?: string | null;
      readonly pricingModel: BillingPricingModel;
      readonly monthlyBaseFee: string;
      readonly commissionRatePercent: string;
      readonly freeTurnoverShieldAmount: string;
      readonly includedModuleKeys: readonly string[];
      readonly sortOrder?: number;
    },
    metadata: EventMetadata,
  ): Result<RegionalBillingPolicyAggregate> {
    if (params.name.trim().length < 2 || params.planCode.trim().length < 2) {
      return err(
        new DomainError(
          'INVALID_PLAN_POLICY',
          'Plan code and display name must be at least 2 characters.',
          400,
        ),
      );
    }

    const agg = new RegionalBillingPolicyAggregate(planId);
    agg.raiseEvent<RegionalBillingPlanUpsertedPayload>(
      'RegionalBillingPlanUpserted',
      {
        planId,
        isNew: params.isNew,
        countryCode: params.countryCode.trim().toUpperCase(),
        currencyCode: params.currencyCode.trim().toUpperCase(),
        brandType: params.brandType,
        planCode: params.planCode.trim().toUpperCase(),
        name: params.name.trim(),
        description: params.description?.trim() || null,
        pricingModel: params.pricingModel,
        monthlyBaseFee: formatMoney(roundMoney(params.monthlyBaseFee)),
        commissionRatePercent: formatMoney(roundMoney(params.commissionRatePercent)),
        freeTurnoverShieldAmount: formatMoney(roundMoney(params.freeTurnoverShieldAmount)),
        includedModuleKeysCsv: params.includedModuleKeys
          .map((m) => m.trim().toUpperCase())
          .join(','),
        sortOrder: params.sortOrder ?? 10,
      },
      metadata,
    );
    return ok(agg);
  }

  public static upsertDiscount(
    discountPolicyId: string,
    params: {
      readonly isNew: boolean;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly name: string;
      readonly halfYearlyDiscountPercent: string;
      readonly yearlyDiscountPercent: string;
      readonly launchPromoPercent: string;
      readonly launchPromoMonths: number;
      readonly referralBonusPercent?: string;
    },
    metadata: EventMetadata,
  ): Result<RegionalBillingPolicyAggregate> {
    if (params.name.trim().length < 2) {
      return err(
        new DomainError(
          'INVALID_DISCOUNT_POLICY',
          'Discount policy name must be at least 2 characters.',
          400,
        ),
      );
    }

    const agg = new RegionalBillingPolicyAggregate(discountPolicyId);
    agg.raiseEvent<RegionalDiscountPolicyUpsertedPayload>(
      'RegionalDiscountPolicyUpserted',
      {
        discountPolicyId,
        isNew: params.isNew,
        countryCode: params.countryCode.trim().toUpperCase(),
        currencyCode: params.currencyCode.trim().toUpperCase(),
        name: params.name.trim(),
        halfYearlyDiscountPercent: formatMoney(roundMoney(params.halfYearlyDiscountPercent)),
        yearlyDiscountPercent: formatMoney(roundMoney(params.yearlyDiscountPercent)),
        launchPromoPercent: formatMoney(roundMoney(params.launchPromoPercent)),
        launchPromoMonths: Math.max(0, params.launchPromoMonths),
        referralBonusPercent: formatMoney(roundMoney(params.referralBonusPercent ?? '0.00')),
      },
      metadata,
    );
    return ok(agg);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'RegionalBillingPlanUpserted') {
      const p = event.payload as RegionalBillingPlanUpsertedPayload;
      this.state.id = p.planId;
      this.state.policyKind = 'PLAN';
      this.state.countryCode = p.countryCode;
      this.state.currencyCode = p.currencyCode;
      this.state.name = p.name;
    } else if (event.eventType === 'RegionalDiscountPolicyUpserted') {
      const p = event.payload as RegionalDiscountPolicyUpsertedPayload;
      this.state.id = p.discountPolicyId;
      this.state.policyKind = 'DISCOUNT';
      this.state.countryCode = p.countryCode;
      this.state.currencyCode = p.currencyCode;
      this.state.name = p.name;
    }
  }

  public get snapshot(): Readonly<RegionalBillingPolicyState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
