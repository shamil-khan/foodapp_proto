import {
  BrandBranchTable,
  BrandTable,
  type HomePickupPrivacyMode,
  type KitchenType,
  type MenuSelectionMode,
  type OperationalStatus,
  sqlSelect,
} from '@foodapp/db';
import type { BranchAggregateState } from '@/brand/domain/branch-aggregate';
import type { BrandAggregateState } from '@/brand/domain/brand-aggregate';
import type { DropPointConfig, TakeawayWhitelistEntry } from '@/brand/domain/location-privacy';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandMetadataRecord {
  readonly name: string;
  readonly countryCode: string;
  readonly currencyCode: string;
}

// Pure read-only lookup & v0 baseline adapter for Brand & Branch command pre-conditions
export class BrandLookupAdapter {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  // Checks whether a brand handle is already registered
  async isHandleTaken(cleanHandle: string): Promise<boolean> {
    const rCols = BrandTable.cols;
    return this.readRepo.exists(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
        ])
        .whereEq(rCols.handle, cleanHandle)
        .compile(),
    );
  }

  // Checks whether a branch slug already exists within a brand and city
  async isBranchSlugTaken(brandId: string, cityKey: string, branchKey: string): Promise<boolean> {
    const bCols = BrandBranchTable.cols;
    return this.readRepo.exists(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
        ])
        .whereEq(bCols.brandId, brandId)
        .whereEq(bCols.cityKey, cityKey)
        .whereEq(bCols.branchKey, branchKey)
        .activeOnly()
        .compile(),
    );
  }

  // Loads minimal brand metadata for BranchCreated event enrichment
  async findBrandMetadata(brandId: string): Promise<BrandMetadataRecord | null> {
    const rCols = BrandTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.name,
          rCols.countryCode,
          rCols.currencyCode,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
  }

  // Loads v0 baseline state for a SQL-seeded or projected Brand row before replaying PgEventStore
  async loadBrandBaseline(brandId: string): Promise<BrandAggregateState | undefined> {
    const rCols = BrandTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandTable).whereEq(rCols.id, brandId).activeOnly().compile(),
    );
    if (!row) return undefined;

    return {
      id: row.id,
      name: row.name,
      handle: row.handle,
      countryCode: row.countryCode,
      currencyCode: row.currencyCode,
      logoUrl: row.logoUrl,
      description: row.description,
      isActiveOverride: row.isActiveOverride,
      initialBranchId: '',
      ownerStaffId: '',
    };
  }

  // Loads v0 baseline state for a SQL-seeded or projected BrandBranch row before replaying PgEventStore
  async loadBranchBaseline(branchId: string): Promise<BranchAggregateState | undefined> {
    const bCols = BrandBranchTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable).whereEq(bCols.id, branchId).activeOnly().compile(),
    );
    if (!row) return undefined;

    return {
      id: row.id,
      brandId: row.brandId,
      name: row.name,
      branchKey: row.branchKey,
      city: row.city,
      cityKey: row.cityKey,
      county: row.county,
      servesOnline: row.servesOnline,
      kitchenType: row.kitchenType as KitchenType,
      postcodeSector: row.postcodeSector,
      streetAddress: row.streetAddress,
      areaLocality: row.areaLocality,
      latitude: row.latitude,
      longitude: row.longitude,
      contactPersonName: row.contactPersonName,
      contactPersonPhone: row.contactPersonPhone,
      contactPersonEmail: row.contactPersonEmail,
      operationalStatus: row.operationalStatus as OperationalStatus,
      statusLockedUntil: row.statusLockedUntil
        ? new Date(row.statusLockedUntil).toISOString()
        : null,
      statusReason: row.statusReason,
      supportsDineIn: row.supportsDineIn,
      supportsTakeaway: row.supportsTakeaway,
      supportsPlatformDelivery: row.supportsPlatformDelivery,
      homePickupPrivacyMode: row.homePickupPrivacyMode as HomePickupPrivacyMode,
      dropPointConfig: row.dropPointConfig as unknown as DropPointConfig | null,
      menuSelectionMode: row.menuSelectionMode as MenuSelectionMode,
      scheduleConfig: row.scheduleConfig,
      approvedTakeawayUserIds: Array.isArray(row.approvedTakeawayUserIds)
        ? (row.approvedTakeawayUserIds as unknown as TakeawayWhitelistEntry[])
        : [],
    };
  }
}
