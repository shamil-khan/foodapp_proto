import {
  BranchCatalogOverrideTable,
  BrandBranchTable,
  BrandTable,
  CatalogItemTable,
  CategoryTable,
  sqlSelect,
} from '@foodapp/db';
import {
  computeEffectiveItemPrice,
  isItemVisibleInBranchCatalog,
} from '@/catalog/domain/catalog-entities';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface DiscoverDishesQuery extends Query<DiscoverDishesResultDto> {
  readonly countryCode?: string;
  readonly city?: string;
  readonly county?: string;
  readonly postcode?: string;
  readonly q?: string;
  readonly tag?: string;
  readonly branchId?: string;
  readonly skip?: number;
  readonly take?: number;
}

export interface DiscoveredDishDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly effectivePrice: number;
  readonly basePrice: number;
  readonly vatRate: string;
  readonly allergenFlags: readonly string[];
  readonly ingredientTags: readonly string[];
  readonly imageUrl: string | null;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly brandId: string;
  readonly brandName: string;
  readonly brandHandle: string;
  readonly brandLogoUrl: string | null;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly brandType: string;
  readonly averagePrepTimeMinutes: number;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
}

export interface DiscoverDishesResultDto {
  readonly items: readonly DiscoveredDishDto[];
  readonly total: number;
  readonly skip: number;
  readonly take: number;
  readonly hasMore: boolean;
}

interface RawDishRow {
  readonly id: string;
  readonly categoryId: string;
  readonly branchId: string | null;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: string;
  readonly vatRate: string;
  readonly allergenFlags: readonly string[] | null;
  readonly ingredientTags: readonly string[] | null;
  readonly imageUrl: string | null;
}

interface RawCategoryRow {
  readonly id: string;
  readonly brandId: string;
  readonly name: string;
}

interface RawBrandRow {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly logoUrl: string | null;
  readonly countryCode: string;
  readonly currencyCode: string;
}

interface RawBranchRow {
  readonly id: string;
  readonly brandId: string;
  readonly name: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly brandType: string;
  readonly catalogSelectionMode: string;
  readonly averagePrepTimeMinutes: number;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
}

interface RawOverrideRow {
  readonly branchId: string;
  readonly catalogItemId: string;
  readonly isIncluded: boolean;
  readonly isAvailable: boolean;
  readonly priceOverride: string | null;
}

// Queries active brand/branch dishes for public storefront discovery with branch overrides & effective pricing
export class DiscoverDishesQueryHandler
  implements QueryHandler<DiscoverDishesQuery, DiscoverDishesResultDto>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  private normalizeTag(raw?: string): string | null {
    if (!raw?.trim()) return null;
    const lower = raw.trim().toLowerCase();
    return lower.startsWith('#') ? lower : `#${lower}`;
  }

  private async fetchEligibleBranches(
    query: DiscoverDishesQuery,
  ): Promise<readonly RawBranchRow[]> {
    const bCols = BrandBranchTable.cols;
    const builder = sqlSelect(BrandBranchTable)
      .select([
        bCols.id,
        bCols.brandId,
        bCols.name,
        bCols.branchKey,
        bCols.city,
        bCols.cityKey,
        bCols.county,
        bCols.postcodeSector,
        bCols.brandType,
        bCols.catalogSelectionMode,
        bCols.averagePrepTimeMinutes,
        bCols.supportsTakeaway,
        bCols.supportsPlatformDelivery,
      ])
      .whereEq(bCols.isActive, true)
      .whereEq(bCols.servesOnline, true)
      .whereEq(bCols.operationalStatus, 'OPEN')
      .activeOnly();

    if (query.branchId) {
      builder.whereEq(bCols.id, query.branchId);
      return this.readRepo.findMany(builder.compile());
    }
    if (query.city?.trim()) {
      builder.whereILike(bCols.city, `%${query.city.trim()}%`);
    }
    if (query.county?.trim()) {
      builder.whereILike(bCols.county, `%${query.county.trim()}%`);
    }
    if (query.postcode?.trim()) {
      builder.whereILike(bCols.postcodeSector, `${query.postcode.trim().toUpperCase()}%`);
    }
    return this.readRepo.findMany(builder.compile());
  }

  private matchesSearchAndTag(params: {
    readonly cleanQ: string;
    readonly cleanTag: string | null;
    readonly tags: readonly string[];
    readonly searchableFields: readonly string[];
  }): boolean {
    if (params.cleanTag && !params.tags.some((t) => t.toLowerCase() === params.cleanTag)) {
      return false;
    }
    if (!params.cleanQ) return true;
    return params.searchableFields.join(' ').toLowerCase().includes(params.cleanQ);
  }

  private collectBranchDishes(params: {
    readonly branch: RawBranchRow;
    readonly brand: RawBrandRow;
    readonly items: readonly RawDishRow[];
    readonly catById: ReadonlyMap<string, RawCategoryRow>;
    readonly overrideMap: ReadonlyMap<string, RawOverrideRow>;
    readonly cleanQ: string;
    readonly cleanTag: string | null;
  }): DiscoveredDishDto[] {
    const out: DiscoveredDishDto[] = [];
    for (const item of params.items) {
      const cat = params.catById.get(item.categoryId);
      if (cat?.brandId !== params.branch.brandId) continue;

      const ov = params.overrideMap.get(`${params.branch.id}:${item.id}`);
      if (
        !isItemVisibleInBranchCatalog({
          branchId: params.branch.id,
          catalogSelectionMode:
            params.branch.catalogSelectionMode === 'OPT_IN_ONLY'
              ? 'OPT_IN_ONLY'
              : 'OPT_OUT_DEFAULT',
          itemBranchId: item.branchId,
          override: ov,
        })
      ) {
        continue;
      }

      const tags = item.ingredientTags ?? [];
      if (
        !this.matchesSearchAndTag({
          cleanQ: params.cleanQ,
          cleanTag: params.cleanTag,
          tags,
          searchableFields: [
            item.name,
            item.description ?? '',
            cat.name,
            params.brand.name,
            params.branch.name,
          ].concat(tags),
        })
      ) {
        continue;
      }

      const basePrice = Number.parseFloat(item.basePrice);
      const effectivePrice = computeEffectiveItemPrice(basePrice, ov?.priceOverride);

      out.push({
        id: item.id,
        name: item.name,
        description: item.description,
        effectivePrice,
        basePrice,
        vatRate: item.vatRate,
        allergenFlags: item.allergenFlags ?? [],
        ingredientTags: tags,
        imageUrl: item.imageUrl,
        categoryId: cat.id,
        categoryName: cat.name,
        brandId: params.brand.id,
        brandName: params.brand.name,
        brandHandle: params.brand.handle,
        brandLogoUrl: params.brand.logoUrl,
        countryCode: params.brand.countryCode,
        currencyCode: params.brand.currencyCode,
        branchId: params.branch.id,
        branchName: params.branch.name,
        branchKey: params.branch.branchKey,
        city: params.branch.city,
        cityKey: params.branch.cityKey,
        county: params.branch.county,
        postcodeSector: params.branch.postcodeSector,
        brandType: params.branch.brandType,
        averagePrepTimeMinutes: params.branch.averagePrepTimeMinutes,
        supportsTakeaway: params.branch.supportsTakeaway,
        supportsPlatformDelivery: params.branch.supportsPlatformDelivery,
      });
    }
    return out;
  }

  async execute(query: DiscoverDishesQuery): Promise<DiscoverDishesResultDto> {
    const skip = Math.max(0, query.skip ?? 0);
    const take = Math.min(Math.max(1, query.take ?? 20), 50);
    const empty: DiscoverDishesResultDto = {
      items: [],
      total: 0,
      skip,
      take,
      hasMore: false,
    };

    const branches = await this.fetchEligibleBranches(query);
    if (branches.length === 0) return empty;

    const rCols = BrandTable.cols;
    const brandBuilder = sqlSelect(BrandTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
        rCols.logoUrl,
        rCols.countryCode,
        rCols.currencyCode,
      ])
      .whereIn(rCols.id, Array.from(new Set(branches.map((b) => b.brandId))))
      .whereEq(rCols.isActiveOverride, true)
      .activeOnly();
    if (query.countryCode?.trim()) {
      brandBuilder.whereEq(rCols.countryCode, query.countryCode.trim().toUpperCase());
    }
    const brands = await this.readRepo.findMany(brandBuilder.compile());
    const brandById = new Map(
      brands.map((b) => [
        b.id,
        b,
      ]),
    );
    const activeBranches = branches.filter((b) => brandById.has(b.brandId));
    if (activeBranches.length === 0) return empty;

    const cCols = CategoryTable.cols;
    const categories = await this.readRepo.findMany(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.brandId,
          cCols.name,
        ])
        .whereIn(cCols.brandId, Array.from(brandById.keys()))
        .activeOnly()
        .compile(),
    );
    if (categories.length === 0) return empty;

    const mCols = CatalogItemTable.cols;
    const oCols = BranchCatalogOverrideTable.cols;
    const [items, overrides] = await Promise.all([
      this.readRepo.findMany(
        sqlSelect(CatalogItemTable)
          .whereIn(
            mCols.categoryId,
            categories.map((c) => c.id),
          )
          .whereEq(mCols.isActive, true)
          .activeOnly()
          .orderBy(mCols.name, 'ASC')
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(BranchCatalogOverrideTable)
          .select([
            oCols.branchId,
            oCols.catalogItemId,
            oCols.isIncluded,
            oCols.isAvailable,
            oCols.priceOverride,
          ])
          .whereIn(
            oCols.branchId,
            activeBranches.map((b) => b.id),
          )
          .activeOnly()
          .compile(),
      ),
    ]);
    const catById = new Map(
      categories.map((c) => [
        c.id,
        c,
      ]),
    );
    const overrideMap = new Map(
      overrides.map((o) => [
        `${o.branchId}:${o.catalogItemId}`,
        o,
      ]),
    );
    const cleanQ = query.q?.trim().toLowerCase() ?? '';
    const cleanTag = this.normalizeTag(query.tag);
    const matched = activeBranches.flatMap((branch) => {
      const brand = brandById.get(branch.brandId);
      return brand
        ? this.collectBranchDishes({
            branch,
            brand,
            items,
            catById,
            overrideMap,
            cleanQ,
            cleanTag,
          })
        : [];
    });
    return {
      items: matched.slice(skip, skip + take),
      total: matched.length,
      skip,
      take,
      hasMore: skip + take < matched.length,
    };
  }
}
