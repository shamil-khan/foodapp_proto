import type {
  HomePickupPrivacyMode,
  KitchenType,
  MenuSelectionMode,
  OperationalStatus,
} from '@foodapp/db';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import type { DomainEvent } from '@/core/domain/domain-event';

export interface BrandRegisteredPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly brandHandle: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly logoUrl: string | null;
  readonly description: string | null;
  readonly layoutTemplateId: string;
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
  readonly kitchenType: KitchenType;
  readonly isMultiBranchEnterprise: boolean;
  readonly ownerStaffId: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

export interface BrandProvisionedPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly brandHandle: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly kitchenType: KitchenType;
  readonly isMultiBranchEnterprise: boolean;
  readonly ownerStaffId: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

export interface BrandStatusUpdatedByAdminPayload {
  readonly brandId: string;
  readonly isActive: boolean;
}

export interface BrandOwnerBootstrappedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly ownerStaffId: string;
  readonly ownerRoleId: string;
}

export interface BrandCatalogInitializedPayload {
  readonly brandId: string;
  readonly branchId: string;
}

export interface BrandOnboardingStepFailedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly ownerStaffId: string;
  readonly failedStep: 'IAM_BOOTSTRAP' | 'CATALOG_INITIALIZATION';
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
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly servesOnline: boolean;
  readonly kitchenType: KitchenType;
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
  readonly menuSelectionMode: MenuSelectionMode;
}

export interface BranchProvisionedPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly menuSelectionMode: MenuSelectionMode;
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
  readonly menuSelectionMode?: MenuSelectionMode;
  readonly scheduleConfig?: Record<string, unknown>;
  readonly contactPersonName?: string;
  readonly contactPersonPhone?: string;
  readonly contactPersonEmail?: string | null;
}

export interface TakeawayWhitelistReviewedPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly customerUserId: string;
  readonly decision: 'APPROVED' | 'REJECTED';
}

export type BrandRegisteredEvent = DomainEvent<BrandRegisteredPayload>;

export type BrandProvisionedEvent = DomainEvent<BrandProvisionedPayload>;

export type BrandStatusUpdatedByAdminEvent = DomainEvent<BrandStatusUpdatedByAdminPayload>;

export type BrandOwnerBootstrappedEvent = DomainEvent<BrandOwnerBootstrappedPayload>;

export type BrandCatalogInitializedEvent = DomainEvent<BrandCatalogInitializedPayload>;

export type BrandOnboardingStepFailedEvent = DomainEvent<BrandOnboardingStepFailedPayload>;

export type BrandOnboardingCompensationEvent = DomainEvent<BrandOnboardingCompensationPayload>;

export type BranchCreatedEvent = DomainEvent<BranchCreatedPayload>;

export type BranchProvisionedEvent = DomainEvent<BranchProvisionedPayload>;

export type BranchStatusUpdatedEvent = DomainEvent<BranchStatusUpdatedPayload>;

export type BranchSettingsUpdatedEvent = DomainEvent<BranchSettingsUpdatedPayload>;

export type TakeawayWhitelistReviewedEvent = DomainEvent<TakeawayWhitelistReviewedPayload>;
