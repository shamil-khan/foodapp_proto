import {
  BrandBranchTable,
  type BrandType,
  type CatalogSelectionMode,
  type HomePickupPrivacyMode,
  type OperationalStatus,
  sqlSelect,
} from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandBranchSummaryDto {
  readonly id: string;
  readonly brandId: string;
  readonly name: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly servesOnline: boolean;
  readonly postcodeSector: string;
  readonly brandType: BrandType;
  readonly streetAddress: string;
  readonly operationalStatus: OperationalStatus;
  readonly statusLockedUntil: string | null;
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly homePickupPrivacyMode: HomePickupPrivacyMode;
  readonly catalogSelectionMode: CatalogSelectionMode;
}

export interface ListBrandBranchesQuery extends Query<BrandBranchSummaryDto[]> {
  readonly brandId: string;
}

// Lists all active branches belonging to a target brand for POS branch switching & management
export class ListBrandBranchesQueryHandler
  implements QueryHandler<ListBrandBranchesQuery, BrandBranchSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListBrandBranchesQuery): Promise<BrandBranchSummaryDto[]> {
    const access = this.authz.assertBrandAccess(query.brandId, 'brand:branch:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const bCols = BrandBranchTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(BrandBranchTable)
        .whereEq(bCols.brandId, query.brandId)
        .activeOnly()
        .orderBy(bCols.city, 'ASC')
        .orderBy(bCols.name, 'ASC')
        .compile(),
    );

    return rows.map((b) => ({
      id: b.id,
      brandId: b.brandId,
      name: b.name,
      branchKey: b.branchKey,
      city: b.city,
      cityKey: b.cityKey,
      county: b.county,
      servesOnline: b.servesOnline,
      postcodeSector: b.postcodeSector,
      brandType: b.brandType as BrandType,
      streetAddress: b.streetAddress,
      operationalStatus: b.operationalStatus as OperationalStatus,
      statusLockedUntil: b.statusLockedUntil ? new Date(b.statusLockedUntil).toISOString() : null,
      supportsDineIn: b.supportsDineIn,
      supportsTakeaway: b.supportsTakeaway,
      supportsPlatformDelivery: b.supportsPlatformDelivery,
      homePickupPrivacyMode: b.homePickupPrivacyMode as HomePickupPrivacyMode,
      catalogSelectionMode: b.catalogSelectionMode as CatalogSelectionMode,
    }));
  }
}
