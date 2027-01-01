import * as crypto from 'node:crypto';
import type { KdsRoutingTarget } from '@/catalog/domain/catalog-events';

export interface SnapshotModifierDto {
  id: string;
  name: string;
  extraPrice: number;
}

export interface SnapshotCatalogItemDto {
  id: string;
  name: string;
  description: string | null;
  basePrice: number;
  effectivePrice: number;
  vatRate: number;
  allergenFlags: string[];
  ingredientTags: string[];
  kdsTarget: KdsRoutingTarget;
  imageUrl: string | null;
  isBranchLocal: boolean;
  modifiers: SnapshotModifierDto[];
}

export interface SnapshotCategoryDto {
  id: string;
  name: string;
  sortWeight: number;
  items: SnapshotCatalogItemDto[];
}

export interface CompiledCatalogSnapshot {
  brandId: string;
  branchId: string;
  brandName: string;
  countryCode: string;
  currencyCode: string;
  branchName: string;
  postcodeSector: string;
  versionHash: string;
  generatedAt: string;
  categories: SnapshotCategoryDto[];
}

/**
 * GoF Builder Pattern: Assembles branch-compiled menu snapshots with branch overrides & tags.
 */
export class CatalogSnapshotBuilder {
  private brandId = '';
  private branchId = '';
  private brandName = '';
  private countryCode = 'GB';
  private currencyCode = 'GBP';
  private branchName = '';
  private postcodeSector = '';
  private readonly categories = new Map<string, SnapshotCategoryDto>();

  setBranchContext(params: {
    brandId: string;
    branchId: string;
    brandName: string;
    countryCode?: string;
    currencyCode?: string;
    branchName: string;
    postcodeSector: string;
  }): this {
    this.brandId = params.brandId;
    this.branchId = params.branchId;
    this.brandName = params.brandName;
    if (params.countryCode) this.countryCode = params.countryCode;
    if (params.currencyCode) this.currencyCode = params.currencyCode;
    this.branchName = params.branchName;
    this.postcodeSector = params.postcodeSector;
    return this;
  }

  addCategory(id: string, name: string, sortWeight: number): this {
    if (!this.categories.has(id)) {
      this.categories.set(id, {
        id,
        name,
        sortWeight,
        items: [],
      });
    }
    return this;
  }

  addMenuItem(categoryId: string, item: SnapshotCatalogItemDto): this {
    const category = this.categories.get(categoryId);
    if (category) {
      category.items.push(item);
    }
    return this;
  }

  build(): CompiledCatalogSnapshot {
    const sortedCategories = Array.from(this.categories.values())
      .filter((c) => c.items.length > 0)
      .sort((a, b) => a.sortWeight - b.sortWeight);

    const payloadToHash = JSON.stringify({
      brandId: this.brandId,
      branchId: this.branchId,
      categories: sortedCategories,
    });

    const versionHash = crypto
      .createHash('sha256')
      .update(payloadToHash)
      .digest('hex')
      .slice(0, 16);

    return {
      brandId: this.brandId,
      branchId: this.branchId,
      brandName: this.brandName,
      countryCode: this.countryCode,
      currencyCode: this.currencyCode,
      branchName: this.branchName,
      postcodeSector: this.postcodeSector,
      versionHash,
      generatedAt: new Date().toISOString(),
      categories: sortedCategories,
    };
  }
}
