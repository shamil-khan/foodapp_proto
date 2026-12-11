import {
  BranchMenuOverrideTable,
  BrandBranchTable,
  BrandTable,
  CatalogBranchProjectionTable,
  CategoryTable,
  ItemModifierTable,
  type KdsRoutingTarget,
  MenuItemTable,
  type MenuPricingPolicyMode,
  type MenuSelectionMode,
  type PriceApprovalStatus,
  PricingPolicyTable,
  sqlSelect,
} from '@foodapp/db';
import {
  DEFAULT_PRICING_POLICY,
  type PricingPolicyConfig,
} from '@/catalog/domain/pricing-workflow';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

type MenuItemRow = NonNullable<typeof MenuItemTable._row>;

type BranchOverrideRow = NonNullable<typeof BranchMenuOverrideTable._row>;

export interface PosCatalogModifierDto {
  readonly id: string;
  readonly name: string;
  readonly extraPrice: number;
}

export interface PosCatalogOverrideDto {
  readonly isIncluded: boolean;
  readonly isAvailable: boolean;
  readonly priceOverride: number | null;
  readonly pendingPriceOverride: number | null;
  readonly approvalStatus: PriceApprovalStatus;
  readonly reviewNote: string | null;
}

export interface PosCatalogItemDto {
  readonly id: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly branchId: string | null;
  readonly isBranchLocal: boolean;
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly effectivePrice: number;
  readonly vatRate: number;
  readonly imageUrl: string | null;
  readonly allergenFlags: readonly string[];
  readonly ingredientTags: readonly string[];
  readonly kdsTarget: KdsRoutingTarget;
  readonly isActive: boolean;
  readonly rowVersion: number;
  readonly modifiers: readonly PosCatalogModifierDto[];
  readonly override: PosCatalogOverrideDto;
}

export interface PosBranchCatalogDto {
  readonly brandId: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly currencyCode: string;
  readonly menuSelectionMode: MenuSelectionMode;
  readonly pricingPolicy: PricingPolicyConfig;
  readonly canManageBrandCatalog: boolean;
  readonly canManageBranchLocalItems: boolean;
  readonly canApprovePrices: boolean;
  readonly categories: readonly {
    readonly id: string;
    readonly name: string;
    readonly sortWeight: number;
  }[];
  readonly items: readonly PosCatalogItemDto[];
}

export interface GetPosBranchCatalogQuery extends Query<PosBranchCatalogDto> {
  readonly branchId: string;
}

export interface GetPricingPolicyQuery extends Query<PricingPolicyConfig> {
  readonly brandId: string;
  readonly branchId?: string | null;
}

async function queryEffectivePricingPolicy(
  readRepo: ReadRepository,
  brandId: string,
  branchId: string | null,
): Promise<PricingPolicyConfig> {
  const pCols = PricingPolicyTable.cols;
  const rows = await readRepo.findMany(
    sqlSelect(PricingPolicyTable)
      .select([
        pCols.branchId,
        pCols.menuPricingMode,
        pCols.maxDirectPriceDeltaPercent,
        pCols.allowBranchLocalItems,
        pCols.maxDirectOrderDiscountPercent,
        pCols.allowFullCompWaiveOff,
        pCols.requireReasonForCompOrDiscount,
        pCols.maxDirectRefundAmount,
      ])
      .whereEq(pCols.brandId, brandId)
      .activeOnly()
      .compile(),
  );

  const chosen =
    (branchId ? rows.find((r) => r.branchId === branchId) : undefined) ??
    rows.find((r) => r.branchId === null);

  if (!chosen) {
    return DEFAULT_PRICING_POLICY;
  }

  return {
    menuPricingMode: chosen.menuPricingMode as MenuPricingPolicyMode,
    maxDirectPriceDeltaPercent: Number.parseFloat(chosen.maxDirectPriceDeltaPercent),
    allowBranchLocalItems: chosen.allowBranchLocalItems,
    maxDirectOrderDiscountPercent: Number.parseFloat(chosen.maxDirectOrderDiscountPercent),
    allowFullCompWaiveOff: chosen.allowFullCompWaiveOff,
    requireReasonForCompOrDiscount: chosen.requireReasonForCompOrDiscount,
    maxDirectRefundAmount: Number.parseFloat(chosen.maxDirectRefundAmount),
  };
}

function buildPosCatalogItemDto(params: {
  readonly item: MenuItemRow;
  readonly branchId: string;
  readonly selectionMode: MenuSelectionMode;
  readonly categoryName: string;
  readonly modifiers: readonly PosCatalogModifierDto[];
  readonly override?: BranchOverrideRow;
}): PosCatalogItemDto {
  const { item, branchId, selectionMode, categoryName, modifiers, override: ov } = params;
  const basePrice = Number.parseFloat(item.basePrice);
  const priceOverride =
    ov && ov.priceOverride !== null ? Number.parseFloat(ov.priceOverride) : null;
  const pendingPriceOverride =
    ov && ov.pendingPriceOverride !== null ? Number.parseFloat(ov.pendingPriceOverride) : null;
  const defaultIncluded = item.branchId === branchId || selectionMode === 'ALL_BRAND_ITEMS';

  return {
    id: item.id,
    categoryId: item.categoryId,
    categoryName,
    branchId: item.branchId,
    isBranchLocal: item.branchId === branchId,
    name: item.name,
    description: item.description,
    basePrice,
    effectivePrice: priceOverride ?? basePrice,
    vatRate: Number.parseFloat(item.vatRate),
    imageUrl: item.imageUrl,
    allergenFlags: item.allergenFlags ?? [],
    ingredientTags: item.ingredientTags ?? [],
    kdsTarget: item.kdsTarget as KdsRoutingTarget,
    isActive: item.isActive,
    rowVersion: item.rowVersion,
    modifiers,
    override: {
      isIncluded: ov ? ov.isIncluded : defaultIncluded,
      isAvailable: ov ? ov.isAvailable : true,
      priceOverride,
      pendingPriceOverride,
      approvalStatus: (ov?.approvalStatus ?? 'NONE') as PriceApprovalStatus,
      reviewNote: ov?.reviewNote ?? null,
    },
  };
}

/**
 * Resolves the effective brand-level or branch-override pricing policy for POS staff,
 * verifying that any supplied `branchId` belongs to the target `brandId`.
 */
export class GetPricingPolicyHandler
  implements QueryHandler<GetPricingPolicyQuery, PricingPolicyConfig>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: GetPricingPolicyQuery): Promise<PricingPolicyConfig> {
    const access = this.authz.assertBrandAccess(query.brandId);
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    if (query.branchId) {
      const bCols = BrandBranchTable.cols;
      const branch = await this.readRepo.findOne(
        sqlSelect(BrandBranchTable)
          .select([
            bCols.brandId,
          ])
          .whereEq(bCols.id, query.branchId)
          .activeOnly()
          .compile(),
      );
      if (!branch || branch.brandId !== query.brandId) {
        throw new DomainError('BRANCH_NOT_FOUND', 'Branch does not belong to target brand.', 404);
      }
    }

    return queryEffectivePricingPolicy(this.readRepo, query.brandId, query.branchId ?? null);
  }
}

/**
 * Returns the complete POS branch catalog read model including inactive/excluded items,
 * branch-local items, modifiers, pending price overrides, and effective UI capability flags.
 */
export class GetPosBranchCatalogHandler
  implements QueryHandler<GetPosBranchCatalogQuery, PosBranchCatalogDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  private async resolveBranchContext(branchId: string): Promise<{
    readonly branchId: string;
    readonly brandId: string;
    readonly branchName: string;
    readonly currencyCode: string;
    readonly menuSelectionMode: string;
  } | null> {
    const pCols = CatalogBranchProjectionTable.cols;
    const proj = await this.readRepo.findOne(
      sqlSelect(CatalogBranchProjectionTable)
        .select([
          pCols.branchId,
          pCols.brandId,
          pCols.branchName,
          pCols.currencyCode,
          pCols.menuSelectionMode,
        ])
        .whereEq(pCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
    if (proj) return proj;

    const bCols = BrandBranchTable.cols;
    const rawBranch = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.brandId,
          bCols.name,
          bCols.menuSelectionMode,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
    if (!rawBranch) return null;

    const rCols = BrandTable.cols;
    const brand = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.currencyCode,
        ])
        .whereEq(rCols.id, rawBranch.brandId)
        .activeOnly()
        .compile(),
    );

    return {
      branchId: rawBranch.id,
      brandId: rawBranch.brandId,
      branchName: rawBranch.name,
      currencyCode: brand?.currencyCode ?? 'GBP',
      menuSelectionMode: rawBranch.menuSelectionMode,
    };
  }

  async execute(query: GetPosBranchCatalogQuery): Promise<PosBranchCatalogDto> {
    const access = this.authz.assertBranchAccess(query.branchId);
    if (!access.ok) throw new DomainError(access.error.code, access.error.message, 403);

    const permCheck = this.authz.assertAnyPermission([
      'catalog:items:manage',
      'catalog:price:update',
      'catalog:price:approve',
      'pricing:policy:manage',
      'platform:support:catalog-override',
    ]);
    if (!permCheck.ok) throw new DomainError(permCheck.error.code, permCheck.error.message, 403);

    const branch = await this.resolveBranchContext(query.branchId);
    if (!branch) throw new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404);

    const policy = await queryEffectivePricingPolicy(
      this.readRepo,
      branch.brandId,
      branch.branchId,
    );

    const cCols = CategoryTable.cols;
    const categories = await this.readRepo.findMany(
      sqlSelect(CategoryTable)
        .select([
          cCols.id,
          cCols.name,
          cCols.sortWeight,
        ])
        .whereEq(cCols.brandId, branch.brandId)
        .activeOnly()
        .orderBy(cCols.sortWeight, 'ASC')
        .orderBy(cCols.name, 'ASC')
        .compile(),
    );
    const catMap = new Map(
      categories.map((c) => [
        c.id,
        c,
      ]),
    );

    const mCols = MenuItemTable.cols;
    const oCols = BranchMenuOverrideTable.cols;
    const [menuItems, overrides] =
      categories.length === 0
        ? [
            [],
            [],
          ]
        : await Promise.all([
            this.readRepo.findMany(
              sqlSelect(MenuItemTable)
                .whereIn(
                  mCols.categoryId,
                  categories.map((c) => c.id),
                )
                .activeOnly()
                .orderBy(mCols.name, 'ASC')
                .compile(),
            ),
            this.readRepo.findMany(
              sqlSelect(BranchMenuOverrideTable)
                .whereEq(oCols.branchId, branch.branchId)
                .activeOnly()
                .compile(),
            ),
          ]);

    const visibleItems = menuItems.filter(
      (item) => item.branchId === null || item.branchId === branch.branchId,
    );
    const modCols = ItemModifierTable.cols;
    const modifiers =
      visibleItems.length === 0
        ? []
        : await this.readRepo.findMany(
            sqlSelect(ItemModifierTable)
              .select([
                modCols.id,
                modCols.menuItemId,
                modCols.name,
                modCols.extraPrice,
              ])
              .whereIn(
                modCols.menuItemId,
                visibleItems.map((i) => i.id),
              )
              .activeOnly()
              .compile(),
          );

    const modsByItem = new Map<string, PosCatalogModifierDto[]>();
    for (const mod of modifiers) {
      const list = modsByItem.get(mod.menuItemId) ?? [];
      list.push({
        id: mod.id,
        name: mod.name,
        extraPrice: Number.parseFloat(mod.extraPrice),
      });
      modsByItem.set(mod.menuItemId, list);
    }

    const overrideMap = new Map(
      overrides.map((o) => [
        o.menuItemId,
        o,
      ]),
    );
    const selectionMode = branch.menuSelectionMode as MenuSelectionMode;
    const canManageBrandCatalog =
      this.authz.isPlatformAdmin() ||
      (this.authz.hasPermission('catalog:items:manage') &&
        this.authz.hasPermission('pricing:policy:manage'));
    const canManageBranchLocalItems =
      canManageBrandCatalog ||
      (this.authz.hasPermission('catalog:items:manage') && policy.allowBranchLocalItems);

    return {
      brandId: branch.brandId,
      branchId: branch.branchId,
      branchName: branch.branchName,
      currencyCode: branch.currencyCode,
      menuSelectionMode: selectionMode,
      pricingPolicy: policy,
      canManageBrandCatalog,
      canManageBranchLocalItems,
      canApprovePrices: this.authz.hasPermission('catalog:price:approve'),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        sortWeight: c.sortWeight,
      })),
      items: visibleItems.map((item) =>
        buildPosCatalogItemDto({
          item,
          branchId: branch.branchId,
          selectionMode,
          categoryName: catMap.get(item.categoryId)?.name ?? 'Uncategorized',
          modifiers: modsByItem.get(item.id) ?? [],
          override: overrideMap.get(item.id),
        }),
      ),
    };
  }
}
