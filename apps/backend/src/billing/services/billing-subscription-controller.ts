import type { Context } from 'hono';
import type { PublishRegionalLegalAgreementCommand } from '@/billing/application/legal/publish-regional-legal-agreement-command-handler';
import type { ActivateCustomQuoteCommand } from '@/billing/application/plans/activate-custom-quote-command-handler';
import type { IssueMandatoryNoticeCommand } from '@/billing/application/plans/issue-mandatory-notice-command-handler';
import type { UpsertRegionalBillingPlanCommand } from '@/billing/application/plans/upsert-regional-billing-plan-command-handler';
import type { UpsertRegionalDiscountPolicyCommand } from '@/billing/application/plans/upsert-regional-discount-policy-command-handler';
import type { PlaceBrandRiskHoldCommand } from '@/billing/application/risk-holds/place-brand-risk-hold-command-handler';
import type { ResolveBrandRiskHoldCommand } from '@/billing/application/risk-holds/resolve-brand-risk-hold-command-handler';
import type { AppEnv } from '@/container';
import type { CommandBus } from '@/core/application/cqrs';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

// HTTP adapter for platform admin regional plans, discounts, custom quotes, statutory notices, legal, and risk holds
export class BillingSubscriptionController {
  private readonly commandBus: CommandBus;

  constructor(commandBus: CommandBus) {
    this.commandBus = commandBus;
  }

  async upsertRegionalPlan(
    c: Context<AppEnv>,
    body: Omit<UpsertRegionalBillingPlanCommand, '_resultType'>,
  ) {
    const res = await this.commandBus.dispatch('UpsertRegionalBillingPlan', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async upsertRegionalDiscount(
    c: Context<AppEnv>,
    body: Omit<UpsertRegionalDiscountPolicyCommand, '_resultType'>,
  ) {
    const res = await this.commandBus.dispatch('UpsertRegionalDiscountPolicy', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async activateCustomQuote(
    c: Context<AppEnv>,
    params: {
      brandId: string;
    },
    body: Omit<ActivateCustomQuoteCommand, '_resultType' | 'brandId'>,
  ) {
    const res = await this.commandBus.dispatch('ActivateCustomQuote', {
      brandId: params.brandId,
      monthlyBaseFee: body.monthlyBaseFee,
      commissionRatePercent: body.commissionRatePercent,
      freeTurnoverShieldAmount: body.freeTurnoverShieldAmount,
      commitmentMonths: body.commitmentMonths,
      auditReason: body.auditReason,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async issueMandatoryNotice(
    c: Context<AppEnv>,
    params: {
      brandId: string;
    },
    body: Omit<IssueMandatoryNoticeCommand, '_resultType' | 'brandId'>,
  ) {
    const res = await this.commandBus.dispatch('IssueMandatoryNotice', {
      brandId: params.brandId,
      noticeType: body.noticeType,
      reason: body.reason,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async publishRegionalLegalAgreement(
    c: Context<AppEnv>,
    body: Omit<PublishRegionalLegalAgreementCommand, '_resultType'>,
  ) {
    const res = await this.commandBus.dispatch('PublishRegionalLegalAgreement', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async placeBrandRiskHold(
    c: Context<AppEnv>,
    body: Omit<PlaceBrandRiskHoldCommand, '_resultType'>,
  ) {
    const res = await this.commandBus.dispatch('PlaceBrandRiskHold', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async resolveBrandRiskHold(
    c: Context<AppEnv>,
    params: {
      holdId: string;
    },
    body: Omit<ResolveBrandRiskHoldCommand, '_resultType' | 'holdId'>,
  ) {
    const res = await this.commandBus.dispatch('ResolveBrandRiskHold', {
      holdId: params.holdId,
      nextStatus: body.nextStatus,
      resolutionOutcome: body.resolutionOutcome,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }
}
