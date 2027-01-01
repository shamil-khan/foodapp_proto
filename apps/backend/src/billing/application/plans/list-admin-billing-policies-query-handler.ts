import {
  BillingAddonPolicyTable,
  BillingDiscountPolicyTable,
  BillingPlanPolicyTable,
  RegionalPaymentGatewayPolicyTable,
  sqlSelect,
} from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { BillingPricingModel, BrandType } from '@/core/domain/shared-types';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface AdminBillingPlanItemDto {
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
  readonly isActive: boolean;
  readonly sortOrder: number;
}

export interface AdminBillingAddonItemDto {
  readonly id: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly moduleKey: string;
  readonly name: string;
  readonly description: string | null;
  readonly monthlyFee: string;
  readonly perOrderFee: string;
  readonly isActive: boolean;
}

export interface AdminBillingDiscountItemDto {
  readonly id: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly name: string;
  readonly halfYearlyDiscountPercent: string;
  readonly yearlyDiscountPercent: string;
  readonly launchPromoPercent: string;
  readonly launchPromoMonths: number;
  readonly referralBonusPercent: string;
  readonly isActive: boolean;
}

export interface AdminBillingGatewayItemDto {
  readonly id: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly gatewayCode: string;
  readonly displayName: string;
  readonly supportedMethods: readonly string[];
  readonly supportsAutoDebit: boolean;
  readonly supportsPayouts: boolean;
  readonly isDefaultForRegion: boolean;
  readonly isActive: boolean;
}

export interface AdminBillingPoliciesDto {
  readonly countryCode: string;
  readonly plans: readonly AdminBillingPlanItemDto[];
  readonly addons: readonly AdminBillingAddonItemDto[];
  readonly discountPolicies: readonly AdminBillingDiscountItemDto[];
  readonly gateways: readonly AdminBillingGatewayItemDto[];
}

export interface ListAdminBillingPoliciesQuery extends Query<AdminBillingPoliciesDto> {
  readonly countryCode?: string;
}

// Lists all regional billing plans, add-ons, discount policies, and payment gateways for Platform Admin
export class ListAdminBillingPoliciesQueryHandler
  implements QueryHandler<ListAdminBillingPoliciesQuery, AdminBillingPoliciesDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListAdminBillingPoliciesQuery): Promise<AdminBillingPoliciesDto> {
    const perm = this.authz.assertPermission('platform:billing-plan:read');
    if (!perm.ok) throw new DomainError(perm.error.code, perm.error.message, 403);

    const cleanCountry = (query.countryCode ?? 'GB').trim().toUpperCase();
    const pCols = BillingPlanPolicyTable.cols;
    const aCols = BillingAddonPolicyTable.cols;
    const dCols = BillingDiscountPolicyTable.cols;
    const gCols = RegionalPaymentGatewayPolicyTable.cols;

    const [plans, addons, discounts, gateways] = await Promise.all([
      this.readRepo.findMany(
        sqlSelect(BillingPlanPolicyTable)
          .whereEq(pCols.countryCode, cleanCountry)
          .activeOnly()
          .orderBy(pCols.brandType, 'ASC')
          .orderBy(pCols.sortOrder, 'ASC')
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(BillingAddonPolicyTable)
          .whereEq(aCols.countryCode, cleanCountry)
          .activeOnly()
          .orderBy(aCols.moduleKey, 'ASC')
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(BillingDiscountPolicyTable)
          .whereEq(dCols.countryCode, cleanCountry)
          .activeOnly()
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(RegionalPaymentGatewayPolicyTable)
          .whereEq(gCols.countryCode, cleanCountry)
          .activeOnly()
          .orderBy(gCols.sortOrder, 'ASC')
          .compile(),
      ),
    ]);

    return {
      countryCode: cleanCountry,
      plans: plans.map((p) => ({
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
        isActive: p.isActive,
        sortOrder: p.sortOrder,
      })),
      addons: addons.map((a) => ({
        id: a.id,
        countryCode: a.countryCode,
        currencyCode: a.currencyCode,
        moduleKey: a.moduleKey,
        name: a.name,
        description: a.description,
        monthlyFee: a.monthlyFee,
        perOrderFee: a.perOrderFee,
        isActive: a.isActive,
      })),
      discountPolicies: discounts.map((d) => ({
        id: d.id,
        countryCode: d.countryCode,
        currencyCode: d.currencyCode,
        name: d.name,
        halfYearlyDiscountPercent: d.halfYearlyDiscountPercent,
        yearlyDiscountPercent: d.yearlyDiscountPercent,
        launchPromoPercent: d.launchPromoPercent,
        launchPromoMonths: d.launchPromoMonths,
        referralBonusPercent: d.referralBonusPercent,
        isActive: d.isActive,
      })),
      gateways: gateways.map((g) => ({
        id: g.id,
        countryCode: g.countryCode,
        currencyCode: g.currencyCode,
        gatewayCode: g.gatewayCode,
        displayName: g.displayName,
        supportedMethods: g.supportedMethods
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        supportsAutoDebit: g.supportsAutoDebit,
        supportsPayouts: g.supportsPayouts,
        isDefaultForRegion: g.isDefaultForRegion,
        isActive: g.isActive,
      })),
    };
  }
}
