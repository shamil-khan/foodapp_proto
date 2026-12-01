import {
  type HomePickupPrivacyMode,
  type KitchenType,
  type OperationalStatus,
  RestaurantBranchTable,
  RestaurantLayoutTable,
  RestaurantTable,
  sqlSelect,
} from '@foodapp/db';
import {
  type DropPointConfig,
  type ProjectedBranchLocation,
  projectBranchLocationForViewer,
  type TakeawayWhitelistEntry,
} from '@/brand/domain/location-privacy';
import type { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import type { RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface StorefrontBranchDto {
  id: string;
  restaurantId: string;
  name: string;
  branchKey: string;
  city: string;
  cityKey: string;
  county: string | null;
  servesOnline: boolean;
  kitchenType: KitchenType;
  operationalStatus: OperationalStatus;
  statusLockedUntil: string | null;
  supportsDineIn: boolean;
  supportsTakeaway: boolean;
  supportsPlatformDelivery: boolean;
  averagePrepTimeMinutes: number;
  scheduleConfig: Record<string, unknown>;
  location: ProjectedBranchLocation;
}

export interface StorefrontBrandDto {
  id: string;
  name: string;
  handle: string;
  logoUrl: string | null;
  description: string | null;
  foodHygieneRating: number | null;
  branding: {
    templateId: string;
    primaryColor: string;
    bannerUrl: string | null;
    galleryImages: unknown;
  } | null;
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
      cities: {
        city: string;
        cityKey: string;
        branches: StorefrontBranchDto[];
      }[];
    };

export interface ListBrandsQuery extends Query<StorefrontBrandDto[]> {
  readonly search?: string;
  readonly city?: string;
  readonly county?: string;
  readonly postcode?: string;
  readonly onlineOnly?: boolean;
  readonly skip?: number;
  readonly take?: number;
}

export class ListBrandsHandler implements QueryHandler<ListBrandsQuery, StorefrontBrandDto[]> {
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  private async resolveMatchingRestaurantIds(query: ListBrandsQuery): Promise<Set<string> | null> {
    const hasBranchFilter = Boolean(
      query.onlineOnly || query.city?.trim() || query.county?.trim() || query.postcode?.trim(),
    );
    if (!hasBranchFilter) return null;

    const bCols = RestaurantBranchTable.cols;
    const branchBuilder = sqlSelect(RestaurantBranchTable)
      .select([
        bCols.restaurantId,
      ])
      .whereEq(bCols.isActive, true)
      .activeOnly();

    if (query.onlineOnly) {
      branchBuilder.whereEq(bCols.servesOnline, true);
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

    const branchRows = await this.readRepo.findMany(branchBuilder.compile());
    return new Set(branchRows.map((b) => b.restaurantId));
  }

  async execute(query: ListBrandsQuery): Promise<StorefrontBrandDto[]> {
    const eligibleIds = await this.resolveMatchingRestaurantIds(query);
    if (eligibleIds && eligibleIds.size === 0) return [];

    const rCols = RestaurantTable.cols;
    const builder = sqlSelect(RestaurantTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
        rCols.logoUrl,
        rCols.description,
        rCols.foodHygieneRating,
      ])
      .whereEq(rCols.isActiveOverride, true)
      .activeOnly();

    if (eligibleIds) {
      builder.whereIn(rCols.id, Array.from(eligibleIds));
    }
    if (query.search?.trim()) {
      builder.whereILike(rCols.name, `%${query.search.trim()}%`);
    }
    const q = builder
      .orderBy(rCols.name, 'ASC')
      .skip(query.skip ?? 0)
      .take(Math.min(query.take ?? 20, 100))
      .compile();
    const brands = await this.readRepo.findMany(q);
    if (brands.length === 0) return [];

    const lCols = RestaurantLayoutTable.cols;
    const lq = sqlSelect(RestaurantLayoutTable)
      .select([
        lCols.restaurantId,
        lCols.templateId,
        lCols.primaryColor,
        lCols.bannerUrl,
        lCols.galleryImages,
      ])
      .whereIn(
        lCols.restaurantId,
        brands.map((b) => b.id),
      )
      .activeOnly()
      .compile();
    const layouts = await this.readRepo.findMany(lq);
    const layoutMap = new Map(
      layouts.map((l) => [
        l.restaurantId,
        l,
      ]),
    );

    return brands.map((b) => {
      const layout = layoutMap.get(b.id);
      return {
        id: b.id,
        name: b.name,
        handle: b.handle,
        logoUrl: b.logoUrl,
        description: b.description,
        foodHygieneRating: b.foodHygieneRating,
        branding: layout
          ? {
              templateId: layout.templateId,
              primaryColor: layout.primaryColor,
              bannerUrl: layout.bannerUrl,
              galleryImages: layout.galleryImages,
            }
          : null,
      };
    });
  }
}

export interface ResolveBrandByHandleQuery extends Query<BrandStorefrontResponseDto | null> {
  readonly brandHandle: string;
}

export class ResolveBrandByHandleHandler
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
    const rCols = RestaurantTable.cols;
    const rq = sqlSelect(RestaurantTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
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

    const lCols = RestaurantLayoutTable.cols;
    const lq = sqlSelect(RestaurantLayoutTable)
      .select([
        lCols.templateId,
        lCols.primaryColor,
        lCols.bannerUrl,
        lCols.galleryImages,
      ])
      .whereEq(lCols.restaurantId, brandRow.id)
      .activeOnly()
      .compile();
    const layout = await this.readRepo.findOne(lq);
    const brand: StorefrontBrandDto = {
      id: brandRow.id,
      name: brandRow.name,
      handle: brandRow.handle,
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

    const bCols = RestaurantBranchTable.cols;
    const bq = sqlSelect(RestaurantBranchTable)
      .whereEq(bCols.restaurantId, brandRow.id)
      .whereEq(bCols.isActive, true)
      .activeOnly()
      .orderBy(bCols.city, 'ASC')
      .orderBy(bCols.name, 'ASC')
      .compile();
    const branchRows = await this.readRepo.findMany(bq);
    if (branchRows.length === 0) return null;

    const isPrivileged =
      this.request.actorSource === 'POS_STAFF' && this.request.restaurantId === brandRow.id;
    const viewerUserId = this.request.actorSource === 'CUSTOMER' ? this.request.actorId : undefined;

    const branches: StorefrontBranchDto[] = await Promise.all(
      branchRows.map(async (b) => {
        const cachedStatus = await this.statusCache.getStatus(b.id);
        return {
          id: b.id,
          restaurantId: b.restaurantId,
          name: b.name,
          branchKey: b.branchKey,
          city: b.city,
          cityKey: b.cityKey,
          county: b.county,
          servesOnline: b.servesOnline,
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
          // Mask home-kitchen exact street address unless viewer is approved on takeaway whitelist or staff
          location: projectBranchLocationForViewer(
            {
              kitchenType: b.kitchenType as KitchenType,
              postcodeSector: b.postcodeSector,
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

    const cityGroups = new Map<
      string,
      {
        city: string;
        cityKey: string;
        branches: StorefrontBranchDto[];
      }
    >();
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

export interface ResolveBranchBySlugQuery
  extends Query<{
    brand: StorefrontBrandDto;
    branch: StorefrontBranchDto;
  } | null> {
  readonly brandHandle: string;
  readonly city: string;
  readonly branch: string;
}

export class ResolveBranchBySlugHandler
  implements
    QueryHandler<
      ResolveBranchBySlugQuery,
      {
        brand: StorefrontBrandDto;
        branch: StorefrontBranchDto;
      } | null
    >
{
  private readonly resolver: ResolveBrandByHandleHandler;

  constructor(readRepo: ReadRepository, statusCache: BranchStatusCache, request: RequestContext) {
    this.resolver = new ResolveBrandByHandleHandler(readRepo, statusCache, request);
  }

  async execute(query: ResolveBranchBySlugQuery): Promise<{
    brand: StorefrontBrandDto;
    branch: StorefrontBranchDto;
  } | null> {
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

export interface AdminBrandSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly postcodeSector: string;
  readonly isActiveOverride: boolean;
  readonly platformFeeRate: string;
  readonly branchCount: number;
  readonly createdAt: string;
}

export interface ListAdminBrandsQuery extends Query<AdminBrandSummaryDto[]> {
  readonly search?: string;
}

export class ListAdminBrandsHandler
  implements QueryHandler<ListAdminBrandsQuery, AdminBrandSummaryDto[]>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: ListAdminBrandsQuery): Promise<AdminBrandSummaryDto[]> {
    const rCols = RestaurantTable.cols;
    const builder = sqlSelect(RestaurantTable)
      .select([
        rCols.id,
        rCols.name,
        rCols.handle,
        rCols.postcodeSector,
        rCols.isActiveOverride,
        rCols.platformFeeRate,
        rCols.createdAt,
      ])
      .activeOnly();
    if (query.search?.trim()) {
      builder.whereILike(rCols.name, `%${query.search.trim()}%`);
    }
    const brands = await this.readRepo.findMany(builder.orderBy(rCols.createdAt, 'DESC').compile());
    if (brands.length === 0) return [];

    const bCols = RestaurantBranchTable.cols;
    const branches = await this.readRepo.findMany(
      sqlSelect(RestaurantBranchTable)
        .select([
          bCols.restaurantId,
        ])
        .whereIn(
          bCols.restaurantId,
          brands.map((b) => b.id),
        )
        .activeOnly()
        .compile(),
    );
    const countMap = new Map<string, number>();
    for (const br of branches) {
      countMap.set(br.restaurantId, (countMap.get(br.restaurantId) ?? 0) + 1);
    }

    return brands.map((b) => ({
      id: b.id,
      name: b.name,
      handle: b.handle,
      postcodeSector: b.postcodeSector,
      isActiveOverride: b.isActiveOverride,
      platformFeeRate: b.platformFeeRate,
      branchCount: countMap.get(b.id) ?? 0,
      createdAt: new Date(b.createdAt).toISOString(),
    }));
  }
}

export interface BrandBranchSummaryDto {
  readonly id: string;
  readonly restaurantId: string;
  readonly name: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly county: string | null;
  readonly servesOnline: boolean;
  readonly kitchenType: KitchenType;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly operationalStatus: OperationalStatus;
  readonly statusLockedUntil: string | null;
  readonly supportsDineIn: boolean;
  readonly supportsTakeaway: boolean;
  readonly supportsPlatformDelivery: boolean;
  readonly homePickupPrivacyMode: HomePickupPrivacyMode;
  readonly menuSelectionMode: string;
}

export interface ListBrandBranchesQuery extends Query<BrandBranchSummaryDto[]> {
  readonly restaurantId: string;
}

export class ListBrandBranchesHandler
  implements QueryHandler<ListBrandBranchesQuery, BrandBranchSummaryDto[]>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(query: ListBrandBranchesQuery): Promise<BrandBranchSummaryDto[]> {
    const bCols = RestaurantBranchTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(RestaurantBranchTable)
        .whereEq(bCols.restaurantId, query.restaurantId)
        .activeOnly()
        .orderBy(bCols.city, 'ASC')
        .orderBy(bCols.name, 'ASC')
        .compile(),
    );

    return rows.map((b) => ({
      id: b.id,
      restaurantId: b.restaurantId,
      name: b.name,
      branchKey: b.branchKey,
      city: b.city,
      cityKey: b.cityKey,
      county: b.county,
      servesOnline: b.servesOnline,
      kitchenType: b.kitchenType as KitchenType,
      postcodeSector: b.postcodeSector,
      streetAddress: b.streetAddress,
      operationalStatus: b.operationalStatus as OperationalStatus,
      statusLockedUntil: b.statusLockedUntil ? new Date(b.statusLockedUntil).toISOString() : null,
      supportsDineIn: b.supportsDineIn,
      supportsTakeaway: b.supportsTakeaway,
      supportsPlatformDelivery: b.supportsPlatformDelivery,
      homePickupPrivacyMode: b.homePickupPrivacyMode as HomePickupPrivacyMode,
      menuSelectionMode: b.menuSelectionMode,
    }));
  }
}
