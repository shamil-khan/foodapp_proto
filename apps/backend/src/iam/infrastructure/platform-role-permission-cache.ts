import {
  PLATFORM_ADMIN_PERMISSIONS,
  type PlatformPermission,
  PlatformStaffRolePermissionTable,
  PlatformStaffRoleTable,
  type redisClient,
  sqlSelect,
  UserTable,
} from '@foodapp/db';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { PlatformRolePermissionStore } from '@/iam/application/contracts/effective-permission-store';

type RedisClientType = typeof redisClient;

const ALLOWED_PLATFORM_PERMS = new Set<string>(PLATFORM_ADMIN_PERMISSIONS);

// Redis cache-aside for internal platform staff roles & permissions
export class PlatformRolePermissionCache implements PlatformRolePermissionStore {
  private static readonly TTL_SECONDS = 3600;
  private readonly readRepo: ReadRepository;
  private readonly redis: RedisClientType;

  constructor(readRepo: ReadRepository, redis: RedisClientType) {
    this.readRepo = readRepo;
    this.redis = redis;
  }

  private async ensureRedisOpen(): Promise<void> {
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
  }

  async getPermissionsForPlatformRole(roleId: string): Promise<readonly PlatformPermission[]> {
    const cacheKey = `platform:role:perms:${roleId}`;
    await this.ensureRedisOpen();

    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached) as PlatformPermission[];
    }

    const rCols = PlatformStaffRoleTable.cols;
    const exists = await this.readRepo.exists(
      sqlSelect(PlatformStaffRoleTable)
        .select([
          rCols.id,
        ])
        .whereEq(rCols.id, roleId)
        .activeOnly()
        .compile(),
    );
    if (!exists) return [];

    const pCols = PlatformStaffRolePermissionTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(PlatformStaffRolePermissionTable)
        .select([
          pCols.permission,
        ])
        .whereEq(pCols.platformStaffRoleId, roleId)
        .activeOnly()
        .compile(),
    );

    const perms = rows
      .map((r) => r.permission)
      .filter((p): p is PlatformPermission => ALLOWED_PLATFORM_PERMS.has(p));

    await this.redis.set(cacheKey, JSON.stringify(perms), {
      EX: PlatformRolePermissionCache.TTL_SECONDS,
    });
    return perms;
  }

  async getPermissionsForPlatformUser(userId: string): Promise<readonly PlatformPermission[]> {
    const uCols = UserTable.cols;
    const userRow = await this.readRepo.findOne(
      sqlSelect(UserTable)
        .select([
          uCols.platformStaffRoleId,
        ])
        .whereEq(uCols.id, userId)
        .activeOnly()
        .compile(),
    );

    if (!userRow?.platformStaffRoleId) {
      return PLATFORM_ADMIN_PERMISSIONS;
    }

    return this.getPermissionsForPlatformRole(userRow.platformStaffRoleId);
  }

  async invalidatePlatformRole(roleId: string): Promise<void> {
    await this.ensureRedisOpen();
    await this.redis.del(`platform:role:perms:${roleId}`);
  }
}
