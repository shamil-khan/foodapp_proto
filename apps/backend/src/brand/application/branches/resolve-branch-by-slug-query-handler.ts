import type {
  StorefrontBranchDto,
  StorefrontBrandDto,
} from '@/brand/application/branches/list-brands-query-handler';
import { ResolveBrandByHandleQueryHandler } from '@/brand/application/branches/resolve-brand-by-handle-query-handler';
import type { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import type { RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface ResolvedBranchSlugDto {
  readonly brand: StorefrontBrandDto;
  readonly branch: StorefrontBranchDto;
}

export interface ResolveBranchBySlugQuery extends Query<ResolvedBranchSlugDto | null> {
  readonly brandHandle: string;
  readonly city: string;
  readonly branch: string;
}

// Resolves an individual branch storefront from /{brand}/{city}/{branch} slugs
export class ResolveBranchBySlugQueryHandler
  implements QueryHandler<ResolveBranchBySlugQuery, ResolvedBranchSlugDto | null>
{
  private readonly resolver: ResolveBrandByHandleQueryHandler;

  constructor(readRepo: ReadRepository, statusCache: BranchStatusCache, request: RequestContext) {
    this.resolver = new ResolveBrandByHandleQueryHandler(readRepo, statusCache, request);
  }

  async execute(query: ResolveBranchBySlugQuery): Promise<ResolvedBranchSlugDto | null> {
    const resolved = await this.resolver.execute({
      brandHandle: query.brandHandle,
    });
    if (!resolved) return null;

    const cleanCity = query.city.trim().toLowerCase();
    const cleanBranch = query.branch.trim().toLowerCase();

    if (resolved.resolutionType === 'SINGLE_LOCATION') {
      return resolved.branch.cityKey === cleanCity && resolved.branch.branchKey === cleanBranch
        ? {
            brand: resolved.brand,
            branch: resolved.branch,
          }
        : null;
    }

    const cityMatch = resolved.cities.find((c) => c.cityKey === cleanCity);
    const branchMatch = cityMatch?.branches.find((b) => b.branchKey === cleanBranch);
    return branchMatch
      ? {
          brand: resolved.brand,
          branch: branchMatch,
        }
      : null;
  }
}
