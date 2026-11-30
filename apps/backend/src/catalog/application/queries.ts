import { ANONYMOUS_ACTOR_ID, CategoryTable, type redisClient, sqlSelect } from '@foodapp/db';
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
        // Lazy public storefront cache warm-up executes under ANONYMOUS_ACTOR_ID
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
