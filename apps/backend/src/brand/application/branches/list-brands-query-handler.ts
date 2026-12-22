import {
  BrandBranchTable,
  BrandLayoutTable,
  BrandTable,
  type KitchenType,
  type OperationalStatus,
  sqlSelect,
} from '@foodapp/db';
import type { ProjectedBranchLocation } from '@/brand/domain/location-privacy';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface StorefrontBranchDto {
  id: string;
  brandId: string;
  name: string;
  branchKey: string;
  city: string;
  cityKey: string;
  county: string | null;
  servesOnline: boolean;
  kitchenType: KitchenType;
  operationalStatus: OperationalStatus;
  statusLockedUntil: string | null;
  supportsDineIn: boolean;
  supportsTakeaway: boolean;
  supportsPlatformDelivery: boolean;
  averagePrepTimeMinutes: number;
  scheduleConfig: Record<string, unknown>;
  location: ProjectedBranchLocation;
}

export interface StorefrontBrandDto {
  id: string;
  name: string;
  handle: string;
  countryCode: string;
  currencyCode: string;
  logoUrl: string | null;
  description: string | null;
  foodHygieneRating: number | null;
  branding: {
    templateId: string;
    primaryColor: string;
    bannerUrl: string | null;
    galleryImages: unknown;
  } | null;
}

export interface ListBrandsQuery extends Query<StorefrontBrandDto[]> {
  readonly search?: string;
  readonly countryCode?: string;
  readonly city?: string;
  readonly county?: string;
  readonly postcode?: string;
  readonly onlineOnly?: boolean;
  readonly skip?: number;
  readonly take?: number;
}

// Lists active storefront brands filtered by country, location, online service, and name search
export class ListBrandsQueryHandler implements QueryHandler<ListBrandsQuery, StorefrontBrandDto[]> {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  // Finds distinct brand IDs matching active branch geography or online-serving filters
  private async resolveMatchingBrandIds(query: ListBrandsQuery): Promise<Set<string> | null> {
    const hasBranchFilter = Boolean(
      query.onlineOnly || query.city?.trim() || query.county?.trim() || query.postcode?.trim(),
    );
    if (!hasBranchFilter) return null;

    const bCols = BrandBranchTable.cols;
    const branchBuilder = sqlSelect(BrandBranchTable)
      .select([
        bCols.brandId,
      ])
      .whereEq(bCols.isActive, true)
      .activeOnly();

    if (query.onlineOnly) {
      branchBuilder.whereEq(bCols.servesOnline, true);
    }
    if (query.city?.trim()) {
      branchBuilder.whereILike(bCols.city, `%${query.city.trim()}%`);
    }
    if (query.county?.trim()) {
      branchBuilder.whereILike(bCols.county, `%${query.county.trim()}%`);
    }
    if (query.postcode?.trim()) {
      branchBuilder.whereILike(bCols.postcodeSector, `${query.postcode.trim().toUpperCase()}%`);
    }

    const branchRows = await this.readRepo.findMany(branchBuilder.compile());
    return new Set(branchRows.map((b) => b.brandId));
  }

  async execute(query: ListBrandsQuery): Promise<StorefrontBrandDto[]> {
    const eligibleIds = await this.resolveMatchingBrandIds(query);
    if (eligibleIds && eligibleIds.size === 0) return [];

    const rCols = BrandTable.cols;
    const builder = sqlSelect(BrandTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
        rCols.countryCode,
        rCols.currencyCode,
        rCols.logoUrl,
        rCols.description,
        rCols.foodHygieneRating,
      ])
      .whereEq(rCols.isActiveOverride, true)
      .activeOnly();

    if (query.countryCode?.trim()) {
      builder.whereEq(rCols.countryCode, query.countryCode.trim().toUpperCase());
    }
    if (eligibleIds) {
      builder.whereIn(rCols.id, Array.from(eligibleIds));
    }
    if (query.search?.trim()) {
      builder.whereILike(rCols.name, `%${query.search.trim()}%`);
    }
    const q = builder
      .orderBy(rCols.name, 'ASC')
      .skip(query.skip ?? 0)
      .take(Math.min(query.take ?? 20, 100))
      .compile();

    const brands = await this.readRepo.findMany(q);
    if (brands.length === 0) return [];

    // Hydrate brand layout themes in a single batch query
    const lCols = BrandLayoutTable.cols;
    const lq = sqlSelect(BrandLayoutTable)
      .select([
        lCols.brandId,
        lCols.templateId,
        lCols.primaryColor,
        lCols.bannerUrl,
        lCols.galleryImages,
      ])
      .whereIn(
        lCols.brandId,
        brands.map((b) => b.id),
      )
      .activeOnly()
      .compile();
    const layouts = await this.readRepo.findMany(lq);
    const layoutMap = new Map(
      layouts.map((l) => [
        l.brandId,
        l,
      ]),
    );

    return brands.map((b) => {
      const layout = layoutMap.get(b.id);
      return {
        id: b.id,
        name: b.name,
        handle: b.handle,
        countryCode: b.countryCode,
        currencyCode: b.currencyCode,
        logoUrl: b.logoUrl,
        description: b.description,
        foodHygieneRating: b.foodHygieneRating,
        branding: layout
          ? {
              templateId: layout.templateId,
              primaryColor: layout.primaryColor,
              bannerUrl: layout.bannerUrl,
              galleryImages: layout.galleryImages,
            }
          : null,
      };
    });
  }
}
