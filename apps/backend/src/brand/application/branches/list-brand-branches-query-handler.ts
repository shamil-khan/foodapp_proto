import {
  BrandBranchTable,
  type HomePickupPrivacyMode,
  type KitchenType,
  type MenuSelectionMode,
  type OperationalStatus,
  sqlSelect,
} from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';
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
  readonly kitchenType: KitchenType;
  readonly streetAddress: string;
  readonly operationalStatus: OperationalStatus;
  readonly statusLockedUntil: string | null;
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly homePickupPrivacyMode: HomePickupPrivacyMode;
  readonly menuSelectionMode: MenuSelectionMode;
}

export interface ListBrandBranchesQuery extends Query<BrandBranchSummaryDto[]> {
  readonly brandId: string;
}

// Lists all active branches belonging to a target brand for POS branch switching & management
export class ListBrandBranchesQueryHandler
  implements QueryHandler<ListBrandBranchesQuery, BrandBranchSummaryDto[]>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: ListBrandBranchesQuery): Promise<BrandBranchSummaryDto[]> {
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
      kitchenType: b.kitchenType as KitchenType,
      streetAddress: b.streetAddress,
      operationalStatus: b.operationalStatus as OperationalStatus,
      statusLockedUntil: b.statusLockedUntil ? new Date(b.statusLockedUntil).toISOString() : null,
      supportsDineIn: b.supportsDineIn,
      supportsTakeaway: b.supportsTakeaway,
      supportsPlatformDelivery: b.supportsPlatformDelivery,
      homePickupPrivacyMode: b.homePickupPrivacyMode as HomePickupPrivacyMode,
      menuSelectionMode: b.menuSelectionMode as MenuSelectionMode,
    }));
  }
}
