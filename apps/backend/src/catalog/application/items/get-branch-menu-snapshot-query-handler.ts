import { ANONYMOUS_ACTOR_ID, type redisClient } from '@foodapp/db';
import type { CompiledMenuSnapshot } from '@/catalog/domain/menu-snapshot-builder';
import type { CatalogSnapshotRepository } from '@/catalog/infrastructure/catalog-snapshot-repository';
import type { Query, QueryHandler } from '@/core/application/cqrs';

type RedisClientType = typeof redisClient;

export interface GetBranchMenuSnapshotQuery extends Query<CompiledMenuSnapshot | null> {
  readonly branchId: string;
}

// Serves compiled branch menu snapshot from Redis cache, falling back to DB snapshot or on-demand rebuild
export class GetBranchMenuSnapshotQueryHandler
  implements QueryHandler<GetBranchMenuSnapshotQuery, CompiledMenuSnapshot | null>
{
  private readonly snapshotRepo: CatalogSnapshotRepository;
  private readonly redis: RedisClientType;

  constructor(snapshotRepo: CatalogSnapshotRepository, redis: RedisClientType) {
    this.snapshotRepo = snapshotRepo;
    this.redis = redis;
  }

  async execute(query: GetBranchMenuSnapshotQuery): Promise<CompiledMenuSnapshot | null> {
    const cacheKey = `menu:branch:${query.branchId}`;
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }

    const cachedRaw = await this.redis.get(cacheKey);
    if (cachedRaw) {
      return JSON.parse(cachedRaw) as CompiledMenuSnapshot;
    }

    let compiled = await this.snapshotRepo.findCompiledSnapshot(query.branchId);
    if (!compiled) {
      compiled = await this.snapshotRepo.rebuildAndPersistSnapshot(
        query.branchId,
        ANONYMOUS_ACTOR_ID,
      );
    }
    if (!compiled) return null;

    await this.redis.set(cacheKey, JSON.stringify(compiled), {
      EX: 3600,
    });
    return compiled;
  }
}
