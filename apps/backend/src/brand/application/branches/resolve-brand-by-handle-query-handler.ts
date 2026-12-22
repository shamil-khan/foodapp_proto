import {
  BrandBranchTable,
  BrandLayoutTable,
  BrandTable,
  type HomePickupPrivacyMode,
  type KitchenType,
  type OperationalStatus,
  sqlSelect,
} from '@foodapp/db';
import type {
  StorefrontBranchDto,
  StorefrontBrandDto,
} from '@/brand/application/branches/list-brands-query-handler';
import {
  type DropPointConfig,
  projectBranchLocationForViewer,
  type TakeawayWhitelistEntry,
} from '@/brand/domain/location-privacy';
import type { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import type { RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface StorefrontCityGroupDto {
  city: string;
  cityKey: string;
  branches: StorefrontBranchDto[];
}

export type BrandStorefrontResponseDto =
  | {
      resolutionType: 'SINGLE_LOCATION';
      brand: StorefrontBrandDto;
      branch: StorefrontBranchDto;
    }
  | {
      resolutionType: 'MULTI_BRANCH';
      brand: StorefrontBrandDto;
      cities: StorefrontCityGroupDto[];
    };

export interface ResolveBrandByHandleQuery extends Query<BrandStorefrontResponseDto | null> {
  readonly brandHandle: string;
}

// Resolves a brand handle into a SINGLE_LOCATION kitchen/storefront or MULTI_BRANCH city tree with viewer privacy redaction
export class ResolveBrandByHandleQueryHandler
  implements QueryHandler<ResolveBrandByHandleQuery, BrandStorefrontResponseDto | null>
{
  private readonly readRepo: ReadRepository;
  private readonly statusCache: BranchStatusCache;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, statusCache: BranchStatusCache, request: RequestContext) {
    this.readRepo = readRepo;
    this.statusCache = statusCache;
    this.request = request;
  }

  async execute(query: ResolveBrandByHandleQuery): Promise<BrandStorefrontResponseDto | null> {
    const rCols = BrandTable.cols;
    const rq = sqlSelect(BrandTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
        rCols.countryCode,
        rCols.currencyCode,
        rCols.logoUrl,
        rCols.description,
        rCols.foodHygieneRating,
      ])
      .whereEq(rCols.handle, query.brandHandle.trim().toLowerCase())
      .whereEq(rCols.isActiveOverride, true)
      .activeOnly()
      .compile();
    const brandRow = await this.readRepo.findOne(rq);
    if (!brandRow) return null;

    const lCols = BrandLayoutTable.cols;
    const lq = sqlSelect(BrandLayoutTable)
      .select([
        lCols.templateId,
        lCols.primaryColor,
        lCols.bannerUrl,
        lCols.galleryImages,
      ])
      .whereEq(lCols.brandId, brandRow.id)
      .activeOnly()
      .compile();
    const layout = await this.readRepo.findOne(lq);
    const brand: StorefrontBrandDto = {
      id: brandRow.id,
      name: brandRow.name,
      handle: brandRow.handle,
      countryCode: brandRow.countryCode,
      currencyCode: brandRow.currencyCode,
      logoUrl: brandRow.logoUrl,
      description: brandRow.description,
      foodHygieneRating: brandRow.foodHygieneRating,
      branding: layout
        ? {
            templateId: layout.templateId,
            primaryColor: layout.primaryColor,
            bannerUrl: layout.bannerUrl,
            galleryImages: layout.galleryImages,
          }
        : null,
    };

    const bCols = BrandBranchTable.cols;
    const bq = sqlSelect(BrandBranchTable)
      .whereEq(bCols.brandId, brandRow.id)
      .whereEq(bCols.isActive, true)
      .activeOnly()
      .orderBy(bCols.city, 'ASC')
      .orderBy(bCols.name, 'ASC')
      .compile();
    const branchRows = await this.readRepo.findMany(bq);
    if (branchRows.length === 0) return null;

    // Apply home-kitchen residential address redaction based on viewer role/whitelist status
    const isPrivileged =
      this.request.actorSource === 'POS_STAFF' && this.request.brandId === brandRow.id;
    const viewerUserId = this.request.actorSource === 'CUSTOMER' ? this.request.actorId : undefined;

    const branches: StorefrontBranchDto[] = await Promise.all(
      branchRows.map(async (b) => {
        const cachedStatus = await this.statusCache.getStatus(b.id);
        return {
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
          operationalStatus: (cachedStatus?.operationalStatus ??
            b.operationalStatus) as OperationalStatus,
          statusLockedUntil:
            cachedStatus?.statusLockedUntil ??
            (b.statusLockedUntil ? new Date(b.statusLockedUntil).toISOString() : null),
          supportsDineIn: b.supportsDineIn,
          supportsTakeaway: b.supportsTakeaway,
          supportsPlatformDelivery: b.supportsPlatformDelivery,
          averagePrepTimeMinutes: b.averagePrepTimeMinutes,
          scheduleConfig: b.scheduleConfig,
          location: projectBranchLocationForViewer(
            {
              postcodeSector: b.postcodeSector,
              kitchenType: b.kitchenType as KitchenType,
              streetAddress: b.streetAddress,
              areaLocality: b.areaLocality,
              latitude: b.latitude,
              longitude: b.longitude,
              contactPersonName: b.contactPersonName,
              contactPersonPhone: b.contactPersonPhone,
              contactPersonEmail: b.contactPersonEmail,
              supportsTakeaway: b.supportsTakeaway,
              homePickupPrivacyMode: b.homePickupPrivacyMode as HomePickupPrivacyMode,
              dropPointConfig: b.dropPointConfig as unknown as DropPointConfig | null,
              approvedTakeawayUserIds: Array.isArray(b.approvedTakeawayUserIds)
                ? (b.approvedTakeawayUserIds as unknown as TakeawayWhitelistEntry[])
                : [],
            },
            {
              userId: viewerUserId,
              isPrivilegedStaffOrRider: isPrivileged,
            },
          ),
        };
      }),
    );

    if (branches.length === 1 && branches[0]) {
      return {
        resolutionType: 'SINGLE_LOCATION',
        brand,
        branch: branches[0],
      };
    }

    // Group multi-branch storefronts by normalized cityKey
    const cityGroups = new Map<string, StorefrontCityGroupDto>();
    for (const br of branches) {
      const grp = cityGroups.get(br.cityKey) ?? {
        city: br.city,
        cityKey: br.cityKey,
        branches: [],
      };
      grp.branches.push(br);
      cityGroups.set(br.cityKey, grp);
    }

    return {
      resolutionType: 'MULTI_BRANCH',
      brand,
      cities: Array.from(cityGroups.values()),
    };
  }
}
