import type { PriceApprovalStatus } from '@foodapp/db';
import type { DomainEvent } from '@/core/domain/domain-event';

export type KdsRoutingTarget = 'KITCHEN_SCREEN' | 'BAR_PRINTER' | 'PASTRY_STATION';

export type MenuPricingMode =
  | 'CENTRAL_LOCKED'
  | 'BRANCH_DIRECT'
  | 'BRANCH_APPROVAL_REQUIRED'
  | 'THRESHOLD_HYBRID';

export type CatalogSelectionMode = 'OPT_OUT_DEFAULT' | 'OPT_IN_ONLY';

export interface CategoryUpsertedPayload {
  readonly categoryId: string;
  readonly brandId: string;
  readonly name: string;
  readonly sortWeight: number;
  readonly isNew: boolean;
}

export interface CategoryDeletedPayload {
  readonly categoryId: string;
  readonly brandId: string;
}

export interface CatalogItemUpsertedPayload {
  readonly catalogItemId: string;
  readonly brandId: string;
  readonly categoryId: string;
  readonly branchId: string | null;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly vatRate: number;
  readonly imageUrl: string | null;
  readonly allergenFlags: readonly string[];
  readonly ingredientTags: readonly string[];
  readonly kdsTarget: KdsRoutingTarget;
  readonly isActive: boolean;
  readonly isNew: boolean;
}

export interface CatalogItemDeletedPayload {
  readonly catalogItemId: string;
  readonly brandId: string;
  readonly branchId: string | null;
}

export interface ItemModifierEntry {
  readonly id?: string;
  readonly name: string;
  readonly extraPrice: number;
}

export interface ResolvedItemModifier {
  readonly id: string;
  readonly name: string;
  readonly extraPrice: number;
}

export interface ItemModifiersReplacedPayload {
  readonly catalogItemId: string;
  readonly brandId: string;
  readonly branchId: string | null;
  readonly modifiers: readonly ResolvedItemModifier[];
}

export interface PricingPolicyUpsertedPayload {
  readonly policyId: string;
  readonly brandId: string;
  readonly branchId: string | null;
  readonly menuPricingMode: MenuPricingMode;
  readonly maxDirectPriceDeltaPercent: number;
  readonly allowBranchLocalItems: boolean;
  readonly maxDirectOrderDiscountPercent: number;
  readonly allowFullCompWaiveOff: boolean;
  readonly requireReasonForCompOrDiscount: boolean;
  readonly maxDirectRefundAmount: number;
  readonly isNew: boolean;
}

export interface BranchCatalogOverrideOutcome {
  readonly approvalStatus: PriceApprovalStatus;
}

export interface BranchCatalogOverrideUpsertedPayload {
  readonly catalogItemId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly defaultIncluded: boolean;
  readonly isIncluded?: boolean;
  readonly isAvailable?: boolean;
  readonly hasPriceChange: boolean;
  readonly approvalStatus: PriceApprovalStatus;
  readonly priceOverride: number | null;
  readonly pendingPriceOverride: number | null;
}

export interface BranchCatalogOverrideReviewedPayload {
  readonly catalogItemId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly overrideRowId: string;
  readonly priceOverride: string;
  readonly approvalStatus: 'APPROVED' | 'REJECTED';
  readonly reviewNote: string | null;
}

export interface BranchCatalogUpdatedPayload {
  readonly branchId: string;
  readonly brandId: string;
  readonly reason: string;
}

export interface BrandCatalogUpdatedPayload {
  readonly brandId: string;
  readonly categoryId?: string;
  readonly catalogItemId?: string;
}

export interface BranchCreatedCatalogPayload {
  readonly branchId: string;
  readonly brandId: string;
  readonly name: string;
  readonly brandType: string;
}

export interface BranchSettingsUpdatedCatalogPayload {
  readonly branchId: string;
  readonly brandId: string;
  readonly catalogSelectionMode?: CatalogSelectionMode;
}

export type BranchCatalogUpdatedEvent = DomainEvent<BranchCatalogUpdatedPayload>;

export type BrandCatalogUpdatedEvent = DomainEvent<BrandCatalogUpdatedPayload>;

export type BranchCreatedCatalogEvent = DomainEvent<BranchCreatedCatalogPayload>;

export type BranchSettingsUpdatedCatalogEvent = DomainEvent<BranchSettingsUpdatedCatalogPayload>;

export type DiscountPresetType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export interface BrandDiscountPresetCreatedPayload {
  readonly presetId: string;
  readonly brandId: string;
  readonly label: string;
  readonly discountType: DiscountPresetType;
  readonly discountValue: string;
  readonly sortOrder: number;
}

export interface BrandDiscountPresetUpdatedPayload {
  readonly presetId: string;
  readonly brandId: string;
  readonly label: string;
  readonly discountType: DiscountPresetType;
  readonly discountValue: string;
  readonly isActive: boolean;
  readonly sortOrder: number;
}

export interface BrandDiscountPresetDeletedPayload {
  readonly presetId: string;
  readonly brandId: string;
}
