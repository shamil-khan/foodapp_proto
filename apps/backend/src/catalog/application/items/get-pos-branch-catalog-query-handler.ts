import {
  BranchCatalogOverrideTable,
  BrandBranchTable,
  BrandTable,
  CatalogBranchProjectionTable,
  CatalogItemTable,
  type CatalogSelectionMode,
  CategoryTable,
  ItemModifierTable,
  type KdsRoutingTarget,
  type PriceApprovalStatus,
  sqlSelect,
} from '@foodapp/db';
import { queryEffectivePricingPolicy } from '@/catalog/application/pricing/get-pricing-policy-query-handler';
import type { PricingPolicyConfig } from '@/catalog/domain/pricing-workflow';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

type MenuItemRow = NonNullable<typeof CatalogItemTable._row>;

type BranchOverrideRow = NonNullable<typeof BranchCatalogOverrideTable._row>;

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

export interface PosCatalogCategoryDto {
  readonly id: string;
  readonly name: string;
  readonly sortWeight: number;
}

interface PosBranchContextRow {
  readonly branchId: string;
  readonly brandId: string;
  readonly branchName: string;
  readonly currencyCode: string;
  readonly catalogSelectionMode: string;
}

export interface PosBranchCatalogDto {
  readonly brandId: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly currencyCode: string;
  readonly catalogSelectionMode: CatalogSelectionMode;
  readonly pricingPolicy: PricingPolicyConfig;
  readonly canManageBrandCatalog: boolean;
  readonly canManageBranchLocalItems: boolean;
  readonly canApprovePrices: boolean;
  readonly categories: readonly PosCatalogCategoryDto[];
  readonly items: readonly PosCatalogItemDto[];
}

export interface GetPosBranchCatalogQuery extends Query<PosBranchCatalogDto> {
  readonly branchId: string;
}

function buildPosCatalogItemDto(params: {
  readonly item: MenuItemRow;
  readonly branchId: string;
  readonly selectionMode: CatalogSelectionMode;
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
  const defaultIncluded = item.branchId === branchId || selectionMode === 'OPT_OUT_DEFAULT';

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

// Loads the complete POS branch catalog including inactive/excluded items, modifiers, and branch overrides
export class GetPosBranchCatalogQueryHandler
  implements QueryHandler<GetPosBranchCatalogQuery, PosBranchCatalogDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  private async resolveBranchContext(branchId: string): Promise<PosBranchContextRow | null> {
    const pCols = CatalogBranchProjectionTable.cols;
    const proj = await this.readRepo.findOne(
      sqlSelect(CatalogBranchProjectionTable)
        .select([
          pCols.branchId,
          pCols.brandId,
          pCols.branchName,
          pCols.currencyCode,
          pCols.catalogSelectionMode,
        ])
        .whereEq(pCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
    if (proj) return proj;

    // Fallback to direct BrandBranch & Brand read when projection is not yet populated
    const bCols = BrandBranchTable.cols;
    const rawBranch = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.brandId,
          bCols.name,
          bCols.catalogSelectionMode,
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
      catalogSelectionMode: rawBranch.catalogSelectionMode,
    };
  }

  async execute(query: GetPosBranchCatalogQuery): Promise<PosBranchCatalogDto> {
    const access = this.authz.assertBranchAccess(query.branchId);
    if (!access.ok) throw new DomainError(access.error.code, access.error.message, 403);

    const permCheck = this.authz.assertAnyPermission([
      'catalog:item:read',
      'catalog:item:create',
      'catalog:item:update',
      'catalog:price:update',
      'catalog:price:review',
      'catalog:policy:update',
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

    const mCols = CatalogItemTable.cols;
    const oCols = BranchCatalogOverrideTable.cols;
    const [menuItems, overrides] =
      categories.length === 0
        ? [
            [],
            [],
          ]
        : await Promise.all([
            this.readRepo.findMany(
              sqlSelect(CatalogItemTable)
                .whereIn(
                  mCols.categoryId,
                  categories.map((c) => c.id),
                )
                .activeOnly()
                .orderBy(mCols.name, 'ASC')
                .compile(),
            ),
            this.readRepo.findMany(
              sqlSelect(BranchCatalogOverrideTable)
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
                modCols.catalogItemId,
                modCols.name,
                modCols.extraPrice,
              ])
              .whereIn(
                modCols.catalogItemId,
                visibleItems.map((i) => i.id),
              )
              .activeOnly()
              .compile(),
          );

    const modsByItem = new Map<string, PosCatalogModifierDto[]>();
    for (const mod of modifiers) {
      const list = modsByItem.get(mod.catalogItemId) ?? [];
      list.push({
        id: mod.id,
        name: mod.name,
        extraPrice: Number.parseFloat(mod.extraPrice),
      });
      modsByItem.set(mod.catalogItemId, list);
    }

    const overrideMap = new Map(
      overrides.map((o) => [
        o.catalogItemId,
        o,
      ]),
    );
    const selectionMode = branch.catalogSelectionMode as CatalogSelectionMode;
    const canManageBrandCatalog =
      this.authz.isPlatformAdmin() ||
      (this.authz.hasPermission('catalog:item:update') &&
        this.authz.hasPermission('catalog:policy:update'));
    const canManageBranchLocalItems =
      canManageBrandCatalog ||
      (this.authz.hasPermission('catalog:item:update') && policy.allowBranchLocalItems);
    return {
      brandId: branch.brandId,
      branchId: branch.branchId,
      branchName: branch.branchName,
      currencyCode: branch.currencyCode,
      catalogSelectionMode: selectionMode,
      pricingPolicy: policy,
      canManageBrandCatalog,
      canManageBranchLocalItems,
      canApprovePrices: this.authz.hasPermission('catalog:price:review'),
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
