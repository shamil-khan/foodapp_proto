import type { Context } from 'hono';
import type { AddBrandPaymentCardCommand } from '@/billing/application/cards/add-brand-payment-card-command-handler';
import type { BrandSubscriptionDetailsDto } from '@/billing/application/cards/get-brand-subscription-query-handler';
import type { SavedBrandCardDto } from '@/billing/application/cards/list-brand-payment-cards-query-handler';
import type { RefundOrderCommand } from '@/billing/application/refunds/refund-order-command-handler';
import type { BrandBillingSummaryDto } from '@/billing/application/settlement/get-brand-billing-query-handler';
import type { SettleMerchantCommand } from '@/billing/application/settlement/settle-merchant-command-handler';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { BrandType } from '@/core/domain/shared-types';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

export interface GetMerchantBillingHttpQuery {
  readonly brandId?: string;
}

export interface SettleMerchantRouteParams {
  readonly brandId: string;
}

// HTTP adapter for regional onboarding options, double-entry ledger summaries, refunds, and merchant settlements
export class BillingSettlementController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;

  constructor(commandBus: CommandBus, queryBus: QueryBus) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
  }

  async getRegionalOnboardingOptions(
    c: Context<AppEnv>,
    query: {
      countryCode: string;
      brandType?: BrandType;
    },
  ) {
    const options = await this.queryBus.ask('GetRegionalOnboardingOptions', {
      countryCode: query.countryCode,
      brandType: query.brandType,
    });
    return c.json(
      {
        countryCode: options.countryCode,
        currencyCode: options.currencyCode,
        plans: options.plans.map((p) => ({
          id: p.id,
          countryCode: p.countryCode,
          currencyCode: p.currencyCode,
          brandType: p.brandType,
          planCode: p.planCode,
          name: p.name,
          description: p.description,
          pricingModel: p.pricingModel,
          monthlyBaseFee: p.monthlyBaseFee,
          commissionRatePercent: p.commissionRatePercent,
          freeTurnoverShieldAmount: p.freeTurnoverShieldAmount,
          includedModuleKeys: Array.from(p.includedModuleKeys),
          sortOrder: p.sortOrder,
        })),
        addons: options.addons.map((a) => ({
          id: a.id,
          moduleKey: a.moduleKey,
          name: a.name,
          description: a.description,
          monthlyFee: a.monthlyFee,
          perOrderFee: a.perOrderFee,
        })),
        discountPolicy: options.discountPolicy
          ? {
              id: options.discountPolicy.id,
              name: options.discountPolicy.name,
              halfYearlyDiscountPercent: options.discountPolicy.halfYearlyDiscountPercent,
              yearlyDiscountPercent: options.discountPolicy.yearlyDiscountPercent,
              launchPromoPercent: options.discountPolicy.launchPromoPercent,
              launchPromoMonths: options.discountPolicy.launchPromoMonths,
              referralBonusPercent: options.discountPolicy.referralBonusPercent,
            }
          : null,
        gateways: options.gateways.map((g) => ({
          id: g.id,
          gatewayCode: g.gatewayCode,
          displayName: g.displayName,
          supportedMethods: Array.from(g.supportedMethods),
          supportsAutoDebit: g.supportsAutoDebit,
          supportsPayouts: g.supportsPayouts,
          isDefaultForRegion: g.isDefaultForRegion,
        })),
        legalAgreement: options.legalAgreement
          ? {
              id: options.legalAgreement.id,
              agreementType: options.legalAgreement.agreementType,
              version: options.legalAgreement.version,
              locale: options.legalAgreement.locale,
              title: options.legalAgreement.title,
              summaryOfChanges: options.legalAgreement.summaryOfChanges,
              contentMarkdown: options.legalAgreement.contentMarkdown,
              contentSha256: options.legalAgreement.contentSha256,
              governingLawJurisdiction: options.legalAgreement.governingLawJurisdiction,
              disputeResolutionVenue: options.legalAgreement.disputeResolutionVenue,
              feeChangeNoticeDays: options.legalAgreement.feeChangeNoticeDays,
              deactivationNoticeDays: options.legalAgreement.deactivationNoticeDays,
              payoutHoldMaxDays: options.legalAgreement.payoutHoldMaxDays,
              requiresExplicitScrollToBottom: options.legalAgreement.requiresExplicitScrollToBottom,
            }
          : null,
      },
      200,
    );
  }

  async getMerchantBilling(c: Context<AppEnv>, query: GetMerchantBillingHttpQuery) {
    try {
      const summary: BrandBillingSummaryDto = await this.queryBus.ask('GetBrandBilling', {
        brandId: query.brandId,
      });
      return c.json(summary, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async refundOrder(c: Context<AppEnv>, body: Omit<RefundOrderCommand, '_resultType'>) {
    const res = await this.commandBus.dispatch('RefundOrder', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async getBrandSubscription(c: Context<AppEnv>, query: GetMerchantBillingHttpQuery) {
    try {
      const sub: BrandSubscriptionDetailsDto = await this.queryBus.ask('GetBrandSubscription', {
        brandId: query.brandId,
      });
      return c.json(sub, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async listBrandCards(c: Context<AppEnv>, query: GetMerchantBillingHttpQuery) {
    try {
      const cards: SavedBrandCardDto[] = await this.queryBus.ask('ListBrandPaymentCards', {
        brandId: query.brandId,
      });
      return c.json(
        {
          cards,
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async addBrandCard(c: Context<AppEnv>, body: Omit<AddBrandPaymentCardCommand, '_resultType'>) {
    const res = await this.commandBus.dispatch('AddBrandPaymentCard', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async setPrimaryBrandCard(
    c: Context<AppEnv>,
    params: {
      cardId: string;
    },
    query: GetMerchantBillingHttpQuery,
  ) {
    const res = await this.commandBus.dispatch('SetPrimaryBrandCard', {
      cardId: params.cardId,
      brandId: query.brandId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async deleteBrandCard(
    c: Context<AppEnv>,
    params: {
      cardId: string;
    },
    query: GetMerchantBillingHttpQuery,
  ) {
    const res = await this.commandBus.dispatch('DeleteBrandPaymentCard', {
      cardId: params.cardId,
      brandId: query.brandId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async settleMerchant(
    c: Context<AppEnv>,
    params: SettleMerchantRouteParams,
    body: Omit<SettleMerchantCommand, '_resultType' | 'brandId'>,
  ) {
    const res = await this.commandBus.dispatch('SettleMerchant', {
      brandId: params.brandId,
      applyLoyaltyOffset: body.applyLoyaltyOffset,
      markPaidReference: body.markPaidReference,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }
}
