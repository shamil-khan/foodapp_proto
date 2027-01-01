import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { RedisClientType } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import {
  findLowestAvailableStationNumber,
  resolvePosHostBrandHandle,
  validateFourDigitStationNumber,
} from '@/iam/domain/terminal-pairing';

const AVAILABILITY_RATE_LIMIT_MAX = 40;
const AVAILABILITY_RATE_LIMIT_WINDOW_SECONDS = 60;

export interface StationAvailabilityDto {
  readonly branchId: string;
  readonly nextAvailableStationNumber: string;
  readonly isRequestedAvailable: boolean;
}

export interface CheckStationAvailabilityQuery extends Query<StationAvailabilityDto> {
  readonly hostHeader?: string | null;
  readonly brandHandle?: string;
  readonly branchId?: string;
  readonly branchKey?: string;
  readonly stationNumber?: string;
  readonly clientIp?: string | null;
}

// Resolves next free 4-digit station number and checks availability for a candidate number
export class CheckStationAvailabilityQueryHandler
  implements QueryHandler<CheckStationAvailabilityQuery, StationAvailabilityDto>
{
  private readonly directory: BrandDirectory;
  private readonly redis: RedisClientType;

  constructor(directory: BrandDirectory, redis: RedisClientType) {
    this.directory = directory;
    this.redis = redis;
  }

  // Enforces lightweight Redis IP rate limiting on unauthenticated terminal setup checks
  private async enforceRateLimit(clientIp?: string | null): Promise<void> {
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
    const bucket = clientIp?.trim() || 'unknown';
    const key = `pos:station-avail:rl:${bucket}`;
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, AVAILABILITY_RATE_LIMIT_WINDOW_SECONDS);
    }
    if (count > AVAILABILITY_RATE_LIMIT_MAX) {
      throw new DomainError(
        'RATE_LIMIT_EXCEEDED',
        'Too many station availability checks. Please wait a moment.',
        429,
      );
    }
  }

  async execute(query: CheckStationAvailabilityQuery): Promise<StationAvailabilityDto> {
    await this.enforceRateLimit(query.clientIp);

    const hostHandle = resolvePosHostBrandHandle(query.hostHeader);
    const requestedHandle = query.brandHandle?.trim().toLowerCase() || null;
    if (hostHandle && requestedHandle && hostHandle !== requestedHandle) {
      throw new DomainError(
        'TENANT_MISMATCH',
        'Requested brand handle does not match the POS subdomain.',
        403,
      );
    }

    const cleanHandle = hostHandle ?? requestedHandle;
    if (!cleanHandle) {
      throw new DomainError(
        'MISSING_TENANT',
        'POS subdomain or brandHandle is required to check station availability.',
        400,
      );
    }

    const brand = await this.directory.findBrandByHandleForPairing(cleanHandle);
    if (!brand?.isActiveOverride) {
      throw new DomainError('BRAND_NOT_FOUND', 'Restaurant brand not found or inactive.', 404);
    }

    const branches = await this.directory.listActiveBranchesForPairing(brand.id);
    if (branches.length === 0) {
      throw new DomainError('BRANCH_NOT_FOUND', 'No active branches found for this brand.', 404);
    }

    let targetBranch = branches.length === 1 ? branches[0] : undefined;
    if (query.branchId) {
      targetBranch = branches.find((b) => b.id === query.branchId);
    } else if (query.branchKey?.trim()) {
      const slug = query.branchKey.trim().toLowerCase();
      targetBranch = branches.find((b) => b.branchKey.toLowerCase() === slug);
    }

    if (!targetBranch) {
      throw new DomainError(
        'BRANCH_NOT_FOUND',
        'Target branch could not be resolved for station availability check.',
        404,
      );
    }

    const activeNumbers = await this.directory.listActiveStationNumbers(brand.id, targetBranch.id);
    const nextAvailableStationNumber = findLowestAvailableStationNumber(activeNumbers);

    if (!query.stationNumber || query.stationNumber.trim().length === 0) {
      return {
        branchId: targetBranch.id,
        nextAvailableStationNumber,
        isRequestedAvailable: true,
      };
    }

    const validRes = validateFourDigitStationNumber(query.stationNumber);
    if (!validRes.ok) {
      throw validRes.error;
    }

    const takenSet = new Set<string>(activeNumbers);
    return {
      branchId: targetBranch.id,
      nextAvailableStationNumber,
      isRequestedAvailable: !takenSet.has(validRes.value),
    };
  }
}
