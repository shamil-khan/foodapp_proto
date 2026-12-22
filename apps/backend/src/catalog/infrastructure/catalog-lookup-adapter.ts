import * as crypto from 'node:crypto';
import {
  BranchMenuOverrideTable,
  BrandBranchTable,
  CategoryTable,
  ItemModifierTable,
  type KdsRoutingTarget,
  MenuItemTable,
  type PriceApprovalStatus,
  PricingPolicyTable,
  sqlSelect,
} from '@foodapp/db';
import type { MenuPricingMode, MenuSelectionMode } from '@/catalog/domain/catalog-events';
import type { CategoryAggregateState } from '@/catalog/domain/category-aggregate';
import type { MenuItemAggregateState } from '@/catalog/domain/menu-item-aggregate';
import type { PricingPolicyAggregateState } from '@/catalog/domain/pricing-policy-aggregate';
import {
  DEFAULT_PRICING_POLICY,
  type PricingPolicyConfig,
} from '@/catalog/domain/pricing-workflow';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface CategorySummaryLookup {
  readonly id: string;
  readonly name: string;
}

export interface BranchCatalogContextLookup {
  readonly brandId: string;
  readonly menuSelectionMode: MenuSelectionMode;
}

export interface PricingPolicyTargetLookup {
  readonly policyId: string;
  readonly isNew: boolean;
  readonly baseline?: PricingPolicyAggregateState;
}

export interface BranchMenuOverrideLookup {
  readonly id: string;
  readonly approvalStatus: PriceApprovalStatus;
  readonly priceOverride: string | null;
  readonly pendingPriceOverride: string | null;
}

// Pure read-only lookup and v0 baseline loader for Catalog command handlers
export class CatalogLookupAdapter {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async findCategoryBaseline(categoryId: string): Promise<CategoryAggregateState | null> {
    const cCols = CategoryTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(CategoryTable).whereEq(cCols.id, categoryId).activeOnly().compile(),
    );
    if (!row) return null;

    return {
      brandId: row.brandId,
      name: row.name,
      sortWeight: row.sortWeight,
      isDeleted: false,
      isNew: false,
    };
  }

  async findCategoryByName(brandId: string, name: string): Promise<CategorySummaryLookup | null> {
    const cCols = CategoryTable.cols;
    return this.readRepo.findOne(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.name,
        ])
        .whereEq(cCols.brandId, brandId)
        .whereILike(cCols.name, name)
        .activeOnly()
        .compile(),
    );
  }

  async hasActiveItemsInCategory(categoryId: string): Promise<boolean> {
    const mCols = MenuItemTable.cols;
    return this.readRepo.exists(
      sqlSelect(MenuItemTable)
        .select([
          mCols.id,
        ])
        .whereEq(mCols.categoryId, categoryId)
        .activeOnly()
        .compile(),
    );
  }

  async categoryExistsInBrand(categoryId: string, brandId: string): Promise<boolean> {
    const cCols = CategoryTable.cols;
    return this.readRepo.exists(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
        ])
        .whereEq(cCols.id, categoryId)
        .whereEq(cCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
  }

  async findBranchContext(branchId: string): Promise<BranchCatalogContextLookup | null> {
    const bCols = BrandBranchTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.brandId,
          bCols.menuSelectionMode,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;

    return {
      brandId: row.brandId,
      menuSelectionMode: row.menuSelectionMode as MenuSelectionMode,
    };
  }

  async findMenuItemBaseline(menuItemId: string): Promise<MenuItemAggregateState | null> {
    const mCols = MenuItemTable.cols;
    const cCols = CategoryTable.cols;
    const modCols = ItemModifierTable.cols;

    const item = await this.readRepo.findOne(
      sqlSelect(MenuItemTable).whereEq(mCols.id, menuItemId).activeOnly().compile(),
    );
    if (!item) return null;

    const cat = await this.readRepo.findOne(
      sqlSelect(CategoryTable)
        .select([
          cCols.brandId,
        ])
        .whereEq(cCols.id, item.categoryId)
        .activeOnly()
        .compile(),
    );
    if (!cat) return null;

    const mods = await this.readRepo.findMany(
      sqlSelect(ItemModifierTable).whereEq(modCols.menuItemId, menuItemId).activeOnly().compile(),
    );

    return {
      brandId: cat.brandId,
      categoryId: item.categoryId,
      branchId: item.branchId,
      name: item.name,
      description: item.description,
      basePrice: Number(item.basePrice),
      vatRate: Number(item.vatRate),
      imageUrl: item.imageUrl,
      allergenFlags: Array.from(item.allergenFlags ?? []),
      ingredientTags: Array.from(item.ingredientTags ?? []),
      kdsTarget: item.kdsTarget as KdsRoutingTarget,
      isActive: item.isActive,
      isDeleted: false,
      isNew: false,
      rowVersion: item.rowVersion,
      modifiers: mods.map((m) => ({
        id: m.id,
        name: m.name,
        extraPrice: Number(m.extraPrice),
      })),
    };
  }

  async findEffectivePricingPolicy(
    brandId: string,
    branchId?: string | null,
  ): Promise<PricingPolicyConfig> {
    const ppCols = PricingPolicyTable.cols;

    if (branchId) {
      const branchPolicy = await this.readRepo.findOne(
        sqlSelect(PricingPolicyTable)
          .whereEq(ppCols.brandId, brandId)
          .whereEq(ppCols.branchId, branchId)
          .activeOnly()
          .compile(),
      );
      if (branchPolicy) {
        return {
          menuPricingMode: branchPolicy.menuPricingMode as MenuPricingMode,
          maxDirectPriceDeltaPercent: Number(branchPolicy.maxDirectPriceDeltaPercent),
          allowBranchLocalItems: branchPolicy.allowBranchLocalItems,
          maxDirectOrderDiscountPercent: Number(branchPolicy.maxDirectOrderDiscountPercent),
          allowFullCompWaiveOff: branchPolicy.allowFullCompWaiveOff,
          requireReasonForCompOrDiscount: branchPolicy.requireReasonForCompOrDiscount,
          maxDirectRefundAmount: Number(branchPolicy.maxDirectRefundAmount),
        };
      }
    }

    const brandPolicy = await this.readRepo.findOne(
      sqlSelect(PricingPolicyTable)
        .whereEq(ppCols.brandId, brandId)
        .whereNull(ppCols.branchId)
        .activeOnly()
        .compile(),
    );
    if (!brandPolicy) return DEFAULT_PRICING_POLICY;

    return {
      menuPricingMode: brandPolicy.menuPricingMode as MenuPricingMode,
      maxDirectPriceDeltaPercent: Number(brandPolicy.maxDirectPriceDeltaPercent),
      allowBranchLocalItems: brandPolicy.allowBranchLocalItems,
      maxDirectOrderDiscountPercent: Number(brandPolicy.maxDirectOrderDiscountPercent),
      allowFullCompWaiveOff: brandPolicy.allowFullCompWaiveOff,
      requireReasonForCompOrDiscount: brandPolicy.requireReasonForCompOrDiscount,
      maxDirectRefundAmount: Number(brandPolicy.maxDirectRefundAmount),
    };
  }

  async findPricingPolicyTarget(
    brandId: string,
    branchId: string | null,
  ): Promise<PricingPolicyTargetLookup> {
    const ppCols = PricingPolicyTable.cols;
    const baseQuery = sqlSelect(PricingPolicyTable).whereEq(ppCols.brandId, brandId).activeOnly();
    const row = await this.readRepo.findOne(
      branchId
        ? baseQuery.whereEq(ppCols.branchId, branchId).compile()
        : baseQuery.whereNull(ppCols.branchId).compile(),
    );

    if (!row) {
      return {
        policyId: crypto.randomUUID(),
        isNew: true,
      };
    }

    return {
      policyId: row.id,
      isNew: false,
      baseline: {
        brandId: row.brandId,
        branchId: row.branchId,
        isNew: false,
        config: {
          menuPricingMode: row.menuPricingMode as MenuPricingMode,
          maxDirectPriceDeltaPercent: Number(row.maxDirectPriceDeltaPercent),
          allowBranchLocalItems: row.allowBranchLocalItems,
          maxDirectOrderDiscountPercent: Number(row.maxDirectOrderDiscountPercent),
          allowFullCompWaiveOff: row.allowFullCompWaiveOff,
          requireReasonForCompOrDiscount: row.requireReasonForCompOrDiscount,
          maxDirectRefundAmount: Number(row.maxDirectRefundAmount),
        },
      },
    };
  }

  async findBranchMenuOverrideRow(
    branchId: string,
    menuItemId: string,
  ): Promise<BranchMenuOverrideLookup | null> {
    const oCols = BranchMenuOverrideTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BranchMenuOverrideTable)
        .select([
          oCols.id,
          oCols.approvalStatus,
          oCols.priceOverride,
          oCols.pendingPriceOverride,
        ])
        .whereEq(oCols.branchId, branchId)
        .whereEq(oCols.menuItemId, menuItemId)
        .activeOnly()
        .compile(),
    );
    if (!row) return null;

    return {
      id: row.id,
      approvalStatus: row.approvalStatus as PriceApprovalStatus,
      priceOverride: row.priceOverride,
      pendingPriceOverride: row.pendingPriceOverride,
    };
  }
}
