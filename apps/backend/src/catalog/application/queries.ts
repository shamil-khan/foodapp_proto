import {
  ANONYMOUS_ACTOR_ID,
  BranchMenuOverrideTable,
  CategoryTable,
  MenuItemTable,
  RestaurantBranchTable,
  RestaurantTable,
  type redisClient,
  sqlSelect,
} from '@foodapp/db';
import type { CompiledMenuSnapshot } from '@/catalog/domain/menu-snapshot-builder';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

type RedisClientType = typeof redisClient;

export interface GetBranchMenuSnapshotQuery extends Query<CompiledMenuSnapshot | null> {
  readonly branchId: string;
  readonly tag?: string;
}

export class GetBranchMenuSnapshotHandler
  implements QueryHandler<GetBranchMenuSnapshotQuery, CompiledMenuSnapshot | null>
{
  private readonly catalogRepo: CatalogRepository;
  private readonly redis: RedisClientType;

  constructor(catalogRepo: CatalogRepository, redis: RedisClientType) {
    this.catalogRepo = catalogRepo;
    this.redis = redis;
  }

  async execute(query: GetBranchMenuSnapshotQuery): Promise<CompiledMenuSnapshot | null> {
    const cacheKey = `menu:snapshot:${query.branchId}`;
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }

    let snapshot: CompiledMenuSnapshot | null = null;
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      snapshot = JSON.parse(cached) as CompiledMenuSnapshot;
    } else {
      snapshot = await this.catalogRepo.getPersistedSnapshot(query.branchId);
      if (!snapshot) {
        snapshot = await this.catalogRepo.rebuildAndPersistSnapshot(
          query.branchId,
          ANONYMOUS_ACTOR_ID,
        );
      }
      if (snapshot) {
        await this.redis.set(cacheKey, JSON.stringify(snapshot), {
          EX: 3600,
        });
      }
    }

    if (!snapshot || !query.tag?.trim()) {
      return snapshot;
    }

    const cleanTag = query.tag.trim().toLowerCase();
    const normalizedTag = cleanTag.startsWith('#') ? cleanTag : `#${cleanTag}`;
    return {
      ...snapshot,
      categories: snapshot.categories
        .map((cat) => ({
          ...cat,
          items: cat.items.filter((item) =>
            item.ingredientTags.some((t) => t.toLowerCase() === normalizedTag),
          ),
        }))
        .filter((cat) => cat.items.length > 0),
    };
  }
}

export interface BrandCategoryDto {
  readonly id: string;
  readonly restaurantId: string;
  readonly name: string;
  readonly sortWeight: number;
}

export interface ListBrandCategoriesQuery extends Query<BrandCategoryDto[]> {
  readonly restaurantId: string;
}

export class ListBrandCategoriesHandler
  implements QueryHandler<ListBrandCategoriesQuery, BrandCategoryDto[]>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: ListBrandCategoriesQuery): Promise<BrandCategoryDto[]> {
    const cCols = CategoryTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.restaurantId,
          cCols.name,
          cCols.sortWeight,
        ])
        .whereEq(cCols.restaurantId, query.restaurantId)
        .activeOnly()
        .orderBy(cCols.sortWeight, 'ASC')
        .orderBy(cCols.name, 'ASC')
        .compile(),
    );

    return rows.map((r) => ({
      id: r.id,
      restaurantId: r.restaurantId,
      name: r.name,
      sortWeight: r.sortWeight,
    }));
  }
}

export interface DiscoveryDishItemDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly effectivePrice: number;
  readonly basePrice: number;
  readonly imageUrl: string | null;
  readonly categoryName: string;
  readonly ingredientTags: readonly string[];
  readonly allergenFlags: readonly string[];
  readonly brandId: string;
  readonly brandName: string;
  readonly brandHandle: string;
  readonly brandLogoUrl: string | null;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly kitchenType: string;
  readonly averagePrepTimeMinutes: number;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
}

export interface DiscoverUkDishesResultDto {
  readonly items: readonly DiscoveryDishItemDto[];
  readonly total: number;
  readonly skip: number;
  readonly take: number;
  readonly hasMore: boolean;
}

export interface DiscoverUkDishesQuery extends Query<DiscoverUkDishesResultDto> {
  readonly city?: string;
  readonly county?: string;
  readonly postcode?: string;
  readonly q?: string;
  readonly tag?: string;
  readonly branchId?: string;
  readonly skip?: number;
  readonly take?: number;
}

export class DiscoverUkDishesHandler
  implements QueryHandler<DiscoverUkDishesQuery, DiscoverUkDishesResultDto>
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

  private async fetchEligibleBranches(query: DiscoverUkDishesQuery) {
    const bCols = RestaurantBranchTable.cols;
    const branchBuilder = sqlSelect(RestaurantBranchTable)
      .whereEq(bCols.isActive, true)
      .whereEq(bCols.servesOnline, true)
      .whereEq(bCols.operationalStatus, 'OPEN')
      .activeOnly();

    if (query.branchId) {
      branchBuilder.whereEq(bCols.id, query.branchId);
      return this.readRepo.findMany(branchBuilder.compile());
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
    return this.readRepo.findMany(branchBuilder.compile());
  }

  private async fetchActiveBrandMap(restaurantIds: readonly string[]) {
    const rCols = RestaurantTable.cols;
    const brands = await this.readRepo.findMany(
      sqlSelect(RestaurantTable)
        .select([
          rCols.id,
          rCols.name,
          rCols.handle,
          rCols.logoUrl,
        ])
        .whereIn(rCols.id, restaurantIds)
        .whereEq(rCols.isActiveOverride, true)
        .activeOnly()
        .compile(),
    );
    return new Map(
      brands.map((r) => [
        r.id,
        r,
      ]),
    );
  }

  private async fetchMenuGraph(restaurantIds: readonly string[], branchIds: readonly string[]) {
    const cCols = CategoryTable.cols;
    const categories = await this.readRepo.findMany(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.restaurantId,
          cCols.name,
        ])
        .whereIn(cCols.restaurantId, restaurantIds)
        .activeOnly()
        .compile(),
    );
    if (categories.length === 0) return null;

    const mCols = MenuItemTable.cols;
    const oCols = BranchMenuOverrideTable.cols;
    const [menuItems, overrides] = await Promise.all([
      this.readRepo.findMany(
        sqlSelect(MenuItemTable)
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
        sqlSelect(BranchMenuOverrideTable)
          .select([
            oCols.branchId,
            oCols.menuItemId,
            oCols.isIncluded,
            oCols.isAvailable,
            oCols.priceOverride,
          ])
          .whereIn(oCols.branchId, branchIds)
          .activeOnly()
          .compile(),
      ),
    ]);

    return {
      categoryMap: new Map(
        categories.map((c) => [
          c.id,
          c,
        ]),
      ),
      menuItems,
      overrideMap: new Map(
        overrides.map((o) => [
          `${o.branchId}:${o.menuItemId}`,
          o,
        ]),
      ),
    };
  }

  private isItemVisibleAtBranch(params: {
    branchId: string;
    menuSelectionMode: string;
    itemBranchId: string | null;
    override?: {
      isIncluded: boolean;
      isAvailable: boolean;
    };
  }): boolean {
    if (params.itemBranchId !== null && params.itemBranchId !== params.branchId) return false;
    if (params.override && !params.override.isAvailable) return false;
    if (params.menuSelectionMode === 'SELECTED_ITEMS_ONLY') {
      return params.itemBranchId === params.branchId || Boolean(params.override?.isIncluded);
    }
    return params.override ? params.override.isIncluded : true;
  }

  private matchesSearchAndTag(params: {
    cleanQ: string;
    cleanTag: string | null;
    tags: readonly string[];
    searchableFields: readonly string[];
  }): boolean {
    if (params.cleanTag && !params.tags.some((t) => t.toLowerCase() === params.cleanTag)) {
      return false;
    }
    if (!params.cleanQ) return true;
    return params.searchableFields.join(' ').toLowerCase().includes(params.cleanQ);
  }

  private collectBranchDishes(params: {
    branch: Awaited<ReturnType<DiscoverUkDishesHandler['fetchEligibleBranches']>>[number];
    brand: {
      id: string;
      name: string;
      handle: string;
      logoUrl: string | null;
    };
    graph: NonNullable<Awaited<ReturnType<DiscoverUkDishesHandler['fetchMenuGraph']>>>;
    cleanQ: string;
    cleanTag: string | null;
  }): DiscoveryDishItemDto[] {
    const { branch, brand, graph, cleanQ, cleanTag } = params;
    const items: DiscoveryDishItemDto[] = [];

    for (const item of graph.menuItems) {
      const cat = graph.categoryMap.get(item.categoryId);
      if (cat?.restaurantId !== branch.restaurantId) continue;

      const ov = graph.overrideMap.get(`${branch.id}:${item.id}`);
      if (
        !this.isItemVisibleAtBranch({
          branchId: branch.id,
          menuSelectionMode: branch.menuSelectionMode,
          itemBranchId: item.branchId,
          override: ov,
        })
      ) {
        continue;
      }

      const tags = item.ingredientTags ?? [];
      if (
        !this.matchesSearchAndTag({
          cleanQ,
          cleanTag,
          tags,
          searchableFields: [
            item.name,
            item.description ?? '',
            cat.name,
            brand.name,
            branch.name,
            ...tags,
          ],
        })
      ) {
        continue;
      }

      const basePrice = Number.parseFloat(item.basePrice);
      const effectivePrice =
        ov && ov.priceOverride !== null ? Number.parseFloat(ov.priceOverride) : basePrice;

      items.push({
        id: item.id,
        name: item.name,
        description: item.description,
        effectivePrice,
        basePrice,
        imageUrl: item.imageUrl,
        categoryName: cat.name,
        ingredientTags: tags,
        allergenFlags: item.allergenFlags ?? [],
        brandId: brand.id,
        brandName: brand.name,
        brandHandle: brand.handle,
        brandLogoUrl: brand.logoUrl,
        branchId: branch.id,
        branchName: branch.name,
        branchKey: branch.branchKey,
        city: branch.city,
        cityKey: branch.cityKey,
        county: branch.county,
        postcodeSector: branch.postcodeSector,
        kitchenType: branch.kitchenType,
        averagePrepTimeMinutes: branch.averagePrepTimeMinutes,
        supportsTakeaway: branch.supportsTakeaway,
        supportsPlatformDelivery: branch.supportsPlatformDelivery,
      });
    }
    return items;
  }

  async execute(query: DiscoverUkDishesQuery): Promise<DiscoverUkDishesResultDto> {
    const skip = Math.max(0, query.skip ?? 0);
    const take = Math.min(Math.max(1, query.take ?? 20), 50);
    const empty = {
      items: [],
      total: 0,
      skip,
      take,
      hasMore: false,
    };

    const branches = await this.fetchEligibleBranches(query);
    if (branches.length === 0) return empty;

    const brandMap = await this.fetchActiveBrandMap(
      Array.from(new Set(branches.map((b) => b.restaurantId))),
    );
    const activeBranches = branches.filter((b) => brandMap.has(b.restaurantId));
    if (activeBranches.length === 0) return empty;

    const graph = await this.fetchMenuGraph(
      Array.from(brandMap.keys()),
      activeBranches.map((b) => b.id),
    );
    if (!graph) return empty;

    const cleanQ = query.q?.trim().toLowerCase() ?? '';
    const cleanTag = this.normalizeTag(query.tag);
    const matched = activeBranches.flatMap((branch) => {
      const brand = brandMap.get(branch.restaurantId);
      return brand
        ? this.collectBranchDishes({
            branch,
            brand,
            graph,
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
