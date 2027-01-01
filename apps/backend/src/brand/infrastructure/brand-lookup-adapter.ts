import {
  BillingAddonPolicyTable,
  BillingPlanPolicyTable,
  BrandBranchTable,
  BrandStaffTable,
  BrandTable,
  type BrandType,
  OrderTable,
  RegionalLegalAgreementTable,
  RegionalPaymentGatewayPolicyTable,
  sqlSelect,
} from '@foodapp/db';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface ActiveLegalAgreementRecord {
  readonly id: string;
  readonly version: string;
  readonly feeChangeNoticeDays: number;
  readonly deactivationNoticeDays: number;
  readonly payoutHoldMaxDays: number;
}

export interface OnboardingSelectionValidationInput {
  readonly countryCode: string;
  readonly brandType?: BrandType;
  readonly planId: string;
  readonly addonModuleKeys?: readonly string[];
  readonly gatewayCode: string;
  readonly termsAcceptedVersion: string;
  readonly referralPartnerCode?: string | null;
  readonly ownerEmail: string;
}

// Read-side lookup adapter for brand handles, branches, regional plans/gateways, and legal agreements
export class BrandLookupAdapter {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async isHandleTaken(handle: string): Promise<boolean> {
    const rCols = BrandTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
        ])
        .whereEq(rCols.handle, handle.toLowerCase())
        .activeOnly()
        .compile(),
    );
    return row !== null;
  }

  async findBrandById(brandId: string) {
    const rCols = BrandTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandTable).whereEq(rCols.id, brandId).activeOnly().compile(),
    );
  }

  async findBrandIdentityAnchorIds(brandId: string): Promise<{
    readonly initialBranchId: string;
    readonly ownerStaffId: string;
  }> {
    const bCols = BrandBranchTable.cols;
    const sCols = BrandStaffTable.cols;
    const [firstBranch, firstStaff] = await Promise.all([
      this.readRepo.findOne(
        sqlSelect(BrandBranchTable)
          .select([
            bCols.id,
          ])
          .whereEq(bCols.brandId, brandId)
          .activeOnly()
          .orderBy(bCols.createdAt, 'ASC')
          .compile(),
      ),
      this.readRepo.findOne(
        sqlSelect(BrandStaffTable)
          .select([
            sCols.id,
          ])
          .whereEq(sCols.brandId, brandId)
          .activeOnly()
          .orderBy(sCols.createdAt, 'ASC')
          .compile(),
      ),
    ]);
    return {
      initialBranchId: firstBranch?.id ?? '',
      ownerStaffId: firstStaff?.id ?? '',
    };
  }

  async findBranchById(brandId: string, branchId: string) {
    const bCols = BrandBranchTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .whereEq(bCols.id, branchId)
        .whereEq(bCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
  }

  async isBranchSlugTaken(brandId: string, cityKey: string, branchKey: string): Promise<boolean> {
    const bCols = BrandBranchTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
        ])
        .whereEq(bCols.brandId, brandId)
        .whereEq(bCols.cityKey, cityKey.toLowerCase())
        .whereEq(bCols.branchKey, branchKey.toLowerCase())
        .activeOnly()
        .compile(),
    );
    return row !== null;
  }

  async hasUnsettledOrdersForBranch(branchId: string): Promise<boolean> {
    const oCols = OrderTable.cols;
    const orders = await this.readRepo.findMany(
      sqlSelect(OrderTable)
        .select([
          oCols.id,
          oCols.status,
        ])
        .whereEq(oCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
    return orders.some(
      (o) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && o.status !== 'REJECTED',
    );
  }

  async findDefaultPlanIdForRegion(countryCode: string, brandType: string): Promise<string | null> {
    const cleanCountry = countryCode.trim().toUpperCase();
    const pCols = BillingPlanPolicyTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BillingPlanPolicyTable)
        .select([
          pCols.id,
        ])
        .whereEq(pCols.countryCode, cleanCountry)
        .whereEq(pCols.brandType, brandType)
        .whereEq(pCols.isActive, true)
        .activeOnly()
        .orderBy(pCols.sortOrder, 'ASC')
        .compile(),
    );
    return row?.id ?? null;
  }

  async findActiveLegalAgreement(
    countryCode: string,
    version: string,
  ): Promise<ActiveLegalAgreementRecord | null> {
    const cleanCountry = countryCode.trim().toUpperCase();
    const aCols = RegionalLegalAgreementTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(RegionalLegalAgreementTable)
        .whereEq(aCols.countryCode, cleanCountry)
        .whereEq(aCols.agreementType, 'MERCHANT_SERVICE_AGREEMENT')
        .whereEq(aCols.version, version.trim())
        .whereEq(aCols.isActive, true)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;
    return {
      id: row.id,
      version: row.version,
      feeChangeNoticeDays: row.feeChangeNoticeDays,
      deactivationNoticeDays: row.deactivationNoticeDays,
      payoutHoldMaxDays: row.payoutHoldMaxDays,
    };
  }

  async validateOnboardingSelections(
    input: OnboardingSelectionValidationInput,
  ): Promise<DomainError | null> {
    const cleanCountry = input.countryCode.trim().toUpperCase();
    const pCols = BillingPlanPolicyTable.cols;
    const plan = await this.readRepo.findOne(
      sqlSelect(BillingPlanPolicyTable)
        .select([
          pCols.id,
          pCols.brandType,
        ])
        .whereEq(pCols.id, input.planId)
        .whereEq(pCols.countryCode, cleanCountry)
        .whereEq(pCols.isActive, true)
        .activeOnly()
        .compile(),
    );
    if (!plan) {
      return new DomainError(
        'INVALID_BILLING_PLAN',
        'Selected billing plan is not active for this country.',
        400,
      );
    }
    if (input.brandType && plan.brandType !== input.brandType) {
      return new DomainError(
        'INVALID_BILLING_PLAN',
        `Selected billing plan is only eligible for ${plan.brandType} brands.`,
        400,
      );
    }

    const requestedAddons = input.addonModuleKeys ?? [];
    if (requestedAddons.length > 0) {
      const aPolicyCols = BillingAddonPolicyTable.cols;
      const activeAddons = await this.readRepo.findMany(
        sqlSelect(BillingAddonPolicyTable)
          .select([
            aPolicyCols.moduleKey,
          ])
          .whereEq(aPolicyCols.countryCode, cleanCountry)
          .whereEq(aPolicyCols.isActive, true)
          .activeOnly()
          .compile(),
      );
      const allowedAddonKeys = new Set(activeAddons.map((row) => row.moduleKey));
      const invalidAddon = requestedAddons.find((key) => !allowedAddonKeys.has(key));
      if (invalidAddon) {
        return new DomainError(
          'INVALID_ADDON_MODULE',
          `Add-on module "${invalidAddon}" is not active for ${cleanCountry}.`,
          400,
        );
      }
    }

    const gCols = RegionalPaymentGatewayPolicyTable.cols;
    const gateway = await this.readRepo.findOne(
      sqlSelect(RegionalPaymentGatewayPolicyTable)
        .select([
          gCols.id,
        ])
        .whereEq(gCols.countryCode, cleanCountry)
        .whereEq(gCols.gatewayCode, input.gatewayCode.trim().toUpperCase())
        .whereEq(gCols.isActive, true)
        .activeOnly()
        .compile(),
    );
    if (!gateway) {
      return new DomainError(
        'INVALID_PAYMENT_GATEWAY',
        'Selected payment gateway is not enabled for this region.',
        400,
      );
    }

    const agreement = await this.findActiveLegalAgreement(cleanCountry, input.termsAcceptedVersion);
    if (!agreement) {
      return new DomainError(
        'INVALID_LEGAL_AGREEMENT',
        'Selected regional legal agreement version is not active.',
        400,
      );
    }

    if (input.referralPartnerCode?.trim()) {
      const code = input.referralPartnerCode.trim().toUpperCase();
      if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
        return new DomainError(
          'INVALID_REFERRAL_CODE',
          'Referral partner code must be 3-32 alphanumeric characters.',
          400,
        );
      }
      const ownerPrefix = input.ownerEmail.trim().toUpperCase().split('@')[0];
      if (ownerPrefix && code === ownerPrefix) {
        return new DomainError(
          'SELF_REFERRAL_FORBIDDEN',
          'Owner email cannot match the referral partner code.',
          400,
        );
      }
    }

    return null;
  }
}
