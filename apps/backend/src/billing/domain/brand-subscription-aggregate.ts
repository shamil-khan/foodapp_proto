import type {
  BrandSubscriptionLockedPayload,
  CustomQuoteActivatedPayload,
  MandatoryNoticeIssuedPayload,
} from '@/billing/domain/billing-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { formatMoney, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  BillingCycle,
  BillingPricingModel,
  BrandSubscriptionStatus,
  BrandType,
} from '@/core/domain/shared-types';

export interface BrandSubscriptionState {
  id: string;
  brandId: string;
  planId: string;
  planCode: string;
  countryCode: string;
  currencyCode: string;
  brandType: BrandType;
  billingCycle: BillingCycle;
  lockedMonthlyBaseFee: string;
  lockedCommissionRatePercent: string;
  lockedFreeTurnoverShieldAmount: string;
  settledTurnoverUsed: string;
  lockedDiscountPercent: string;
  promoEndsAt: string | null;
  commitmentEndsAt: string;
  subscriptionStatus: BrandSubscriptionStatus;
  noticeEffectiveAt: string | null;
  addonModuleKeys?: string[];
}

const INITIAL_SUBSCRIPTION_STATE: BrandSubscriptionState = {
  id: '',
  brandId: '',
  planId: '',
  planCode: '',
  countryCode: 'GB',
  currencyCode: 'GBP',
  brandType: 'SINGLE_BRANCH',
  billingCycle: 'MONTHLY',
  lockedMonthlyBaseFee: '0.00',
  lockedCommissionRatePercent: '0.00',
  lockedFreeTurnoverShieldAmount: '0.00',
  settledTurnoverUsed: '0.00',
  lockedDiscountPercent: '0.00',
  promoEndsAt: null,
  commitmentEndsAt: new Date(0).toISOString(),
  subscriptionStatus: 'ACTIVE',
  noticeEffectiveAt: null,
};

function addMonths(base: Date, months: number): Date {
  const next = new Date(base.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

// Event-sourced Aggregate Root governing regional plan term-lock, Best-Discount-Wins, custom quotes, and statutory notice
export class BrandSubscriptionAggregate extends AggregateRoot<BrandSubscriptionState> {
  private constructor(
    id: string,
    state: BrandSubscriptionState = structuredClone(INITIAL_SUBSCRIPTION_STATE),
  ) {
    super(id, 'BrandSubscriptionAggregate', state);
  }

  public static empty(id: string): BrandSubscriptionAggregate {
    return new BrandSubscriptionAggregate(id);
  }

  public static fromSnapshot(
    id: string,
    state: BrandSubscriptionState,
  ): BrandSubscriptionAggregate {
    return new BrandSubscriptionAggregate(id, structuredClone(state));
  }

  public static lockInitialSubscription(
    subscriptionId: string,
    params: {
      readonly brandId: string;
      readonly planId: string;
      readonly planCode: string;
      readonly pricingModel: BillingPricingModel;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly brandType: BrandType;
      readonly billingCycle: BillingCycle;
      readonly monthlyBaseFee: string;
      readonly commissionRatePercent: string;
      readonly freeTurnoverShieldAmount: string;
      readonly halfYearlyDiscountPercent: string;
      readonly yearlyDiscountPercent: string;
      readonly launchPromoPercent: string;
      readonly launchPromoMonths: number;
      readonly addonModuleKeys: readonly string[];
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<BrandSubscriptionAggregate> {
    const now = params.now ?? new Date();
    const isCustomQuote = params.pricingModel === 'CUSTOM_QUOTE';

    const cycleDiscount =
      params.billingCycle === 'YEARLY'
        ? Number.parseFloat(params.yearlyDiscountPercent)
        : params.billingCycle === 'HALF_YEARLY'
          ? Number.parseFloat(params.halfYearlyDiscountPercent)
          : 0;
    const promoDiscount = isCustomQuote ? 0 : Number.parseFloat(params.launchPromoPercent);
    const bestDiscount = Math.max(cycleDiscount, promoDiscount);

    const promoEndsAt =
      promoDiscount > 0 && params.launchPromoMonths > 0
        ? addMonths(now, params.launchPromoMonths).toISOString()
        : null;

    const commitmentMonths =
      params.billingCycle === 'YEARLY'
        ? 12
        : params.billingCycle === 'HALF_YEARLY'
          ? 6
          : Math.max(1, params.launchPromoMonths || 1);
    const commitmentEndsAt = addMonths(now, commitmentMonths).toISOString();

    const agg = new BrandSubscriptionAggregate(subscriptionId);
    agg.raiseEvent<BrandSubscriptionLockedPayload>(
      'BrandSubscriptionLocked',
      {
        subscriptionId,
        brandId: params.brandId,
        planId: params.planId,
        planCode: params.planCode,
        countryCode: params.countryCode,
        currencyCode: params.currencyCode,
        brandType: params.brandType,
        billingCycle: params.billingCycle,
        lockedMonthlyBaseFee: formatMoney(roundMoney(params.monthlyBaseFee)),
        lockedCommissionRatePercent: formatMoney(roundMoney(params.commissionRatePercent)),
        lockedFreeTurnoverShieldAmount: formatMoney(roundMoney(params.freeTurnoverShieldAmount)),
        lockedDiscountPercent: formatMoney(roundMoney(bestDiscount)),
        promoEndsAt,
        commitmentEndsAt,
        subscriptionStatus: isCustomQuote ? 'PENDING_CUSTOM_QUOTE' : 'ACTIVE',
        addonModuleKeys: Array.from(params.addonModuleKeys),
      },
      metadata,
    );
    return ok(agg);
  }

  public activateCustomQuote(
    params: {
      readonly monthlyBaseFee: string;
      readonly commissionRatePercent: string;
      readonly freeTurnoverShieldAmount: string;
      readonly commitmentMonths: number;
      readonly auditReason: string;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.subscriptionStatus !== 'PENDING_CUSTOM_QUOTE') {
      return err(
        new DomainError(
          'INVALID_SUBSCRIPTION_STATUS',
          'Only PENDING_CUSTOM_QUOTE subscriptions can be activated via custom quote.',
          409,
        ),
      );
    }
    const cleanReason = params.auditReason.trim();
    if (cleanReason.length < 3) {
      return err(
        new DomainError('AUDIT_REASON_REQUIRED', 'Audit reason (min 3 chars) is required.', 400),
      );
    }

    const now = params.now ?? new Date();
    const commitmentEndsAt = addMonths(now, Math.max(1, params.commitmentMonths)).toISOString();

    this.raiseEvent<CustomQuoteActivatedPayload>(
      'CustomQuoteActivated',
      {
        subscriptionId: this.id,
        brandId: this.state.brandId,
        lockedMonthlyBaseFee: formatMoney(roundMoney(params.monthlyBaseFee)),
        lockedCommissionRatePercent: formatMoney(roundMoney(params.commissionRatePercent)),
        lockedFreeTurnoverShieldAmount: formatMoney(roundMoney(params.freeTurnoverShieldAmount)),
        commitmentEndsAt,
        auditReason: cleanReason,
      },
      metadata,
    );
    return ok(undefined);
  }

  public issueMandatoryNotice(
    params: {
      readonly noticeType: 'FEE_CHANGE' | 'DEACTIVATION';
      readonly statutoryNoticeDays: number;
      readonly reason: string;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const now = params.now ?? new Date();
    const commitmentEnd = new Date(this.state.commitmentEndsAt);
    if (params.noticeType === 'FEE_CHANGE' && commitmentEnd > now) {
      return err(
        new DomainError(
          'TERM_LOCK_ACTIVE',
          `Cannot issue fee-change notice before commitment term ends at ${commitmentEnd.toISOString()}.`,
          409,
        ),
      );
    }

    const cleanReason = params.reason.trim();
    if (cleanReason.length < 5) {
      return err(
        new DomainError('NOTICE_REASON_REQUIRED', 'Detailed notice reason is required.', 400),
      );
    }

    const effectiveAt = new Date(
      now.getTime() + Math.max(1, params.statutoryNoticeDays) * 86_400_000,
    ).toISOString();

    this.raiseEvent<MandatoryNoticeIssuedPayload>(
      'MandatoryNoticeIssued',
      {
        subscriptionId: this.id,
        brandId: this.state.brandId,
        noticeType: params.noticeType,
        noticeDaysApplied: params.statutoryNoticeDays,
        noticeEffectiveAt: effectiveAt,
        reason: cleanReason,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'BrandSubscriptionLocked') {
      const p = event.payload as BrandSubscriptionLockedPayload;
      this.state.id = p.subscriptionId;
      this.state.brandId = p.brandId;
      this.state.planId = p.planId;
      this.state.planCode = p.planCode;
      this.state.countryCode = p.countryCode;
      this.state.currencyCode = p.currencyCode;
      this.state.brandType = p.brandType;
      this.state.billingCycle = p.billingCycle;
      this.state.lockedMonthlyBaseFee = p.lockedMonthlyBaseFee;
      this.state.lockedCommissionRatePercent = p.lockedCommissionRatePercent;
      this.state.lockedFreeTurnoverShieldAmount = p.lockedFreeTurnoverShieldAmount;
      this.state.lockedDiscountPercent = p.lockedDiscountPercent;
      this.state.promoEndsAt = p.promoEndsAt;
      this.state.commitmentEndsAt = p.commitmentEndsAt;
      this.state.subscriptionStatus = p.subscriptionStatus;
      this.state.addonModuleKeys = Array.from(p.addonModuleKeys);
    } else if (event.eventType === 'CustomQuoteActivated') {
      const p = event.payload as CustomQuoteActivatedPayload;
      this.state.lockedMonthlyBaseFee = p.lockedMonthlyBaseFee;
      this.state.lockedCommissionRatePercent = p.lockedCommissionRatePercent;
      this.state.lockedFreeTurnoverShieldAmount = p.lockedFreeTurnoverShieldAmount;
      this.state.commitmentEndsAt = p.commitmentEndsAt;
      this.state.subscriptionStatus = 'ACTIVE';
    } else if (event.eventType === 'MandatoryNoticeIssued') {
      const p = event.payload as MandatoryNoticeIssuedPayload;
      this.state.subscriptionStatus = 'NOTICE_PERIOD';
      this.state.noticeEffectiveAt = p.noticeEffectiveAt;
    }
  }

  public get snapshot(): Readonly<BrandSubscriptionState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
