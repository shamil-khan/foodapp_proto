import type {
  BrandType,
  CatalogSelectionMode,
  HomePickupPrivacyMode,
  OperationalStatus,
} from '@foodapp/db';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { BillingCycle } from '@/core/domain/shared-types';

export interface BrandRegisteredPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly brandHandle: string;
  readonly brandType: BrandType;
  readonly legalEntityName: string | null;
  readonly companyRegistrationNumber: string | null;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly logoUrl: string | null;
  readonly description: string | null;
  readonly layoutTemplateId: string;
  readonly enableCustomerDiscounts: boolean;
  readonly isVatRegistered: boolean;
  readonly vatNumber: string | null;
  readonly billingEmail: string;
  readonly referralPartnerCode: string | null;
  readonly selectedGatewayCode: string;
  readonly payoutAccountId: string | null;
  readonly planId: string;
  readonly billingCycle: BillingCycle;
  readonly addonModuleKeys: readonly string[];
  readonly paymentMethodToken: string | null;
  readonly agreementId: string;
  readonly termsAcceptedVersion: string;
  readonly termsAcceptedAt: string;
  readonly acceptedIp: string;
  readonly acceptedUserAgent: string | null;
  readonly recoveryPublicKey: string;
  readonly recoveryPrivateKeyEncrypted: string;
  readonly recoveryKeyVersion: number;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly servesOnline: boolean;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly areaLocality: string | null;
  readonly latitude: string | null;
  readonly longitude: string | null;
  readonly contactPersonName: string;
  readonly contactPersonPhone: string;
  readonly contactPersonEmail: string | null;
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly dropPointConfig: DropPointConfig | null;
  readonly ownerStaffId: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

export interface BrandOnboardedPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly brandHandle: string;
  readonly brandType: BrandType;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly enableCustomerDiscounts: boolean;
  readonly referralPartnerCode: string | null;
  readonly selectedGatewayCode: string;
  readonly payoutAccountId: string | null;
  readonly planId: string;
  readonly billingCycle: BillingCycle;
  readonly addonModuleKeys: readonly string[];
  readonly paymentMethodToken: string | null;
  readonly agreementId: string;
  readonly termsAcceptedVersion: string;
  readonly acceptedIp: string;
  readonly acceptedUserAgent: string | null;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly ownerStaffId: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

export interface BrandSettingsUpdatedPayload {
  readonly brandId: string;
  readonly enableCustomerDiscounts: boolean;
}

export interface BrandStatusUpdatedByAdminPayload {
  readonly brandId: string;
  readonly isActive: boolean;
}

export interface BrandRecoveryKeyRotatedPayload {
  readonly brandId: string;
  readonly recoveryPublicKey: string;
  readonly recoveryPrivateKeyEncrypted: string;
  readonly recoveryKeyVersion: number;
  readonly auditReason: string;
}

export interface IamBrandOnboardingCompletedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly ownerStaffId: string;
  readonly ownerRoleId: string;
}

export interface CatalogBrandOnboardingCompletedPayload {
  readonly brandId: string;
  readonly branchId: string;
}

export interface BillingBrandOnboardingCompletedPayload {
  readonly brandId: string;
  readonly subscriptionId: string;
}

export interface BrandOnboardingStepFailedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly ownerStaffId: string;
  readonly failedStep: 'IAM_ONBOARDING' | 'CATALOG_ONBOARDING' | 'BILLING_ONBOARDING';
  readonly reason: string;
}

export interface BrandOnboardingCompensationPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly ownerStaffId: string;
  readonly reason: string;
}

export interface BranchCreatedPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly brandType: BrandType;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly servesOnline: boolean;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly areaLocality: string | null;
  readonly latitude: string | null;
  readonly longitude: string | null;
  readonly contactPersonName: string;
  readonly contactPersonPhone: string;
  readonly contactPersonEmail: string | null;
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly catalogSelectionMode: CatalogSelectionMode;
}

export interface BranchProvisionedPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly brandType: BrandType;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly catalogSelectionMode: CatalogSelectionMode;
}

export interface BranchStatusUpdatedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly operationalStatus: OperationalStatus;
  readonly statusLockedUntil: string | null;
  readonly statusReason: string | null;
}

export interface BranchSettingsUpdatedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly county?: string | null;
  readonly servesOnline?: boolean;
  readonly supportsDineIn?: boolean;
  readonly supportsTakeaway?: boolean;
  readonly supportsPlatformDelivery?: boolean;
  readonly homePickupPrivacyMode?: HomePickupPrivacyMode;
  readonly dropPointConfig?: DropPointConfig | null;
  readonly catalogSelectionMode?: CatalogSelectionMode;
  readonly scheduleConfig?: Record<string, unknown>;
  readonly contactPersonName?: string;
  readonly contactPersonPhone?: string;
  readonly contactPersonEmail?: string | null;
}

export interface BranchRelocatedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly areaLocality: string | null;
  readonly latitude: string | null;
  readonly longitude: string | null;
  readonly auditReason: string;
}

export interface BranchDeactivatedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly deactivatedAt: string;
  readonly auditReason: string;
}

export interface TakeawayWhitelistReviewedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly customerUserId: string;
  readonly decision: 'APPROVED' | 'REJECTED';
}

export type BrandRegisteredEvent = DomainEvent<BrandRegisteredPayload>;

export type BrandOnboardedEvent = DomainEvent<BrandOnboardedPayload>;

export type BrandStatusUpdatedByAdminEvent = DomainEvent<BrandStatusUpdatedByAdminPayload>;

export type BrandRecoveryKeyRotatedEvent = DomainEvent<BrandRecoveryKeyRotatedPayload>;

export type IamBrandOnboardingCompletedEvent = DomainEvent<IamBrandOnboardingCompletedPayload>;

export type CatalogBrandOnboardingCompletedEvent =
  DomainEvent<CatalogBrandOnboardingCompletedPayload>;

export type BillingBrandOnboardingCompletedEvent =
  DomainEvent<BillingBrandOnboardingCompletedPayload>;

export type BrandOnboardingStepFailedEvent = DomainEvent<BrandOnboardingStepFailedPayload>;

export type BrandOnboardingCompensationEvent = DomainEvent<BrandOnboardingCompensationPayload>;

export type BranchCreatedEvent = DomainEvent<BranchCreatedPayload>;

export type BranchProvisionedEvent = DomainEvent<BranchProvisionedPayload>;

export type BranchStatusUpdatedEvent = DomainEvent<BranchStatusUpdatedPayload>;

export type BranchSettingsUpdatedEvent = DomainEvent<BranchSettingsUpdatedPayload>;

export type BranchRelocatedEvent = DomainEvent<BranchRelocatedPayload>;

export type BranchDeactivatedEvent = DomainEvent<BranchDeactivatedPayload>;

export type TakeawayWhitelistReviewedEvent = DomainEvent<TakeawayWhitelistReviewedPayload>;
