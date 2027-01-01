import {
  BillingAddonPolicyTable,
  BillingDiscountPolicyTable,
  BillingPlanPolicyTable,
  RegionalLegalAgreementTable,
  RegionalPaymentGatewayPolicyTable,
  sqlSelect,
} from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { BillingPricingModel, BrandType } from '@/core/domain/shared-types';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface RegionalPlanDto {
  readonly id: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly brandType: BrandType;
  readonly planCode: string;
  readonly name: string;
  readonly description: string | null;
  readonly pricingModel: BillingPricingModel;
  readonly monthlyBaseFee: string;
  readonly commissionRatePercent: string;
  readonly freeTurnoverShieldAmount: string;
  readonly includedModuleKeys: readonly string[];
  readonly sortOrder: number;
}

export interface RegionalAddonDto {
  readonly id: string;
  readonly moduleKey: string;
  readonly name: string;
  readonly description: string | null;
  readonly monthlyFee: string;
  readonly perOrderFee: string;
}

export interface RegionalDiscountPolicyDto {
  readonly id: string;
  readonly name: string;
  readonly halfYearlyDiscountPercent: string;
  readonly yearlyDiscountPercent: string;
  readonly launchPromoPercent: string;
  readonly launchPromoMonths: number;
  readonly referralBonusPercent: string;
}

export interface RegionalGatewayDto {
  readonly id: string;
  readonly gatewayCode: string;
  readonly displayName: string;
  readonly supportedMethods: readonly string[];
  readonly supportsAutoDebit: boolean;
  readonly supportsPayouts: boolean;
  readonly isDefaultForRegion: boolean;
}

export interface RegionalLegalAgreementDto {
  readonly id: string;
  readonly agreementType: string;
  readonly version: string;
  readonly locale: string;
  readonly title: string;
  readonly summaryOfChanges: string | null;
  readonly contentMarkdown: string;
  readonly contentSha256: string;
  readonly governingLawJurisdiction: string;
  readonly disputeResolutionVenue: string;
  readonly feeChangeNoticeDays: number;
  readonly deactivationNoticeDays: number;
  readonly payoutHoldMaxDays: number;
  readonly requiresExplicitScrollToBottom: boolean;
}

export interface RegionalOnboardingOptionsDto {
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly plans: readonly RegionalPlanDto[];
  readonly addons: readonly RegionalAddonDto[];
  readonly discountPolicy: RegionalDiscountPolicyDto | null;
  readonly gateways: readonly RegionalGatewayDto[];
  readonly legalAgreement: RegionalLegalAgreementDto | null;
}

export interface GetRegionalOnboardingOptionsQuery extends Query<RegionalOnboardingOptionsDto> {
  readonly countryCode: string;
  readonly brandType?: BrandType;
}

// Public query loading active regional plans, add-ons, Best-Discount-Wins policy, gateways & legal agreement
export class GetRegionalOnboardingOptionsQueryHandler
  implements QueryHandler<GetRegionalOnboardingOptionsQuery, RegionalOnboardingOptionsDto>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: GetRegionalOnboardingOptionsQuery): Promise<RegionalOnboardingOptionsDto> {
    const cleanCountry = query.countryCode.trim().toUpperCase();
    const pCols = BillingPlanPolicyTable.cols;
    const planBuilder = sqlSelect(BillingPlanPolicyTable)
      .whereEq(pCols.countryCode, cleanCountry)
      .whereEq(pCols.isActive, true)
      .activeOnly()
      .orderBy(pCols.sortOrder, 'ASC');
    if (query.brandType) {
      planBuilder.whereEq(pCols.brandType, query.brandType);
    }

    const aCols = BillingAddonPolicyTable.cols;
    const dCols = BillingDiscountPolicyTable.cols;
    const gCols = RegionalPaymentGatewayPolicyTable.cols;
    const lCols = RegionalLegalAgreementTable.cols;

    const [planRows, addonRows, discountRow, gatewayRows, legalRow] = await Promise.all([
      this.readRepo.findMany(planBuilder.compile()),
      this.readRepo.findMany(
        sqlSelect(BillingAddonPolicyTable)
          .whereEq(aCols.countryCode, cleanCountry)
          .whereEq(aCols.isActive, true)
          .activeOnly()
          .compile(),
      ),
      this.readRepo.findOne(
        sqlSelect(BillingDiscountPolicyTable)
          .whereEq(dCols.countryCode, cleanCountry)
          .whereEq(dCols.isActive, true)
          .activeOnly()
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(RegionalPaymentGatewayPolicyTable)
          .whereEq(gCols.countryCode, cleanCountry)
          .whereEq(gCols.isActive, true)
          .activeOnly()
          .orderBy(gCols.sortOrder, 'ASC')
          .compile(),
      ),
      this.readRepo.findOne(
        sqlSelect(RegionalLegalAgreementTable)
          .whereEq(lCols.countryCode, cleanCountry)
          .whereEq(lCols.agreementType, 'MERCHANT_SERVICE_AGREEMENT')
          .whereEq(lCols.isActive, true)
          .activeOnly()
          .orderBy(lCols.effectiveFrom, 'DESC')
          .compile(),
      ),
    ]);

    const currencyCode =
      planRows[0]?.currencyCode ??
      gatewayRows[0]?.currencyCode ??
      (cleanCountry === 'PK' ? 'PKR' : cleanCountry === 'US' ? 'USD' : 'GBP');

    return {
      countryCode: cleanCountry,
      currencyCode,
      plans: planRows.map((p) => ({
        id: p.id,
        countryCode: p.countryCode,
        currencyCode: p.currencyCode,
        brandType: p.brandType as BrandType,
        planCode: p.planCode,
        name: p.name,
        description: p.description,
        pricingModel: p.pricingModel as BillingPricingModel,
        monthlyBaseFee: p.monthlyBaseFee,
        commissionRatePercent: p.commissionRatePercent,
        freeTurnoverShieldAmount: p.freeTurnoverShieldAmount,
        includedModuleKeys: p.includedModuleKeys
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        sortOrder: p.sortOrder,
      })),
      addons: addonRows.map((a) => ({
        id: a.id,
        moduleKey: a.moduleKey,
        name: a.name,
        description: a.description,
        monthlyFee: a.monthlyFee,
        perOrderFee: a.perOrderFee,
      })),
      discountPolicy: discountRow
        ? {
            id: discountRow.id,
            name: discountRow.name,
            halfYearlyDiscountPercent: discountRow.halfYearlyDiscountPercent,
            yearlyDiscountPercent: discountRow.yearlyDiscountPercent,
            launchPromoPercent: discountRow.launchPromoPercent,
            launchPromoMonths: discountRow.launchPromoMonths,
            referralBonusPercent: discountRow.referralBonusPercent,
          }
        : null,
      gateways: gatewayRows.map((g) => ({
        id: g.id,
        gatewayCode: g.gatewayCode,
        displayName: g.displayName,
        supportedMethods: g.supportedMethods
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        supportsAutoDebit: g.supportsAutoDebit,
        supportsPayouts: g.supportsPayouts,
        isDefaultForRegion: g.isDefaultForRegion,
      })),
      legalAgreement: legalRow
        ? {
            id: legalRow.id,
            agreementType: legalRow.agreementType,
            version: legalRow.version,
            locale: legalRow.locale,
            title: legalRow.title,
            summaryOfChanges: legalRow.summaryOfChanges,
            contentMarkdown: legalRow.contentMarkdown,
            contentSha256: legalRow.contentSha256,
            governingLawJurisdiction: legalRow.governingLawJurisdiction,
            disputeResolutionVenue: legalRow.disputeResolutionVenue,
            feeChangeNoticeDays: legalRow.feeChangeNoticeDays,
            deactivationNoticeDays: legalRow.deactivationNoticeDays,
            payoutHoldMaxDays: legalRow.payoutHoldMaxDays,
            requiresExplicitScrollToBottom: legalRow.requiresExplicitScrollToBottom,
          }
        : null,
    };
  }
}
