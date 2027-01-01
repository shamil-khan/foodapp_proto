import type { CatalogSelectionMode, KdsRoutingTarget } from '@/catalog/domain/catalog-events';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export function normalizeIngredientTags(tags?: readonly string[]): string[] {
  return Array.from(
    new Set(
      (tags ?? [])
        .map((t) => {
          const clean = t.trim().toLowerCase();
          if (!clean) return '';
          return clean.startsWith('#') ? clean : `#${clean}`;
        })
        .filter(Boolean),
    ),
  );
}

export function normalizeAllergenFlags(flags?: readonly string[]): string[] {
  return Array.from(new Set((flags ?? []).map((f) => f.trim().toUpperCase()).filter(Boolean)));
}

export interface NormalizedCatalogItemDraft {
  readonly name: string;
  readonly description: string | null;
  readonly basePrice: number;
  readonly vatRate: number;
  readonly imageUrl: string | null;
  readonly allergenFlags: string[];
  readonly ingredientTags: string[];
  readonly kdsTarget: KdsRoutingTarget;
}

export function validateCatalogItemDraft(input: {
  readonly name: string;
  readonly description?: string | null;
  readonly basePrice: number;
  readonly vatRate?: number;
  readonly imageUrl?: string | null;
  readonly allergenFlags?: readonly string[];
  readonly ingredientTags?: readonly string[];
  readonly kdsTarget?: KdsRoutingTarget;
}): Result<NormalizedCatalogItemDraft> {
  const name = input.name.trim();
  if (name.length < 2) {
    return err(
      new DomainError('INVALID_ITEM_NAME', 'Menu item name must be at least 2 characters.', 400),
    );
  }
  if (!Number.isFinite(input.basePrice) || input.basePrice < 0) {
    return err(new DomainError('INVALID_PRICE', 'Menu item basePrice cannot be negative.', 400));
  }
  const vatRate = input.vatRate ?? 20;
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) {
    return err(
      new DomainError('INVALID_VAT_RATE', 'Menu item vatRate must be between 0 and 100.', 400),
    );
  }

  return ok({
    name,
    description: input.description?.trim() ? input.description.trim() : null,
    basePrice: Number(input.basePrice.toFixed(2)),
    vatRate: Number(vatRate.toFixed(2)),
    imageUrl: input.imageUrl?.trim() ? input.imageUrl.trim() : null,
    allergenFlags: normalizeAllergenFlags(input.allergenFlags),
    ingredientTags: normalizeIngredientTags(input.ingredientTags),
    kdsTarget: input.kdsTarget ?? 'KITCHEN_SCREEN',
  });
}

export interface NormalizedCatalogItemPatch {
  readonly categoryId?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly basePrice?: string;
  readonly vatRate?: string;
  readonly imageUrl?: string | null;
  readonly allergenFlags?: string[];
  readonly ingredientTags?: string[];
  readonly kdsTarget?: KdsRoutingTarget;
  readonly isActive?: boolean;
}

function validatePatchNumbers(basePrice?: number, vatRate?: number): Result<void> {
  if (basePrice !== undefined && (!Number.isFinite(basePrice) || basePrice < 0)) {
    return err(new DomainError('INVALID_PRICE', 'Menu item basePrice cannot be negative.', 400));
  }
  if (vatRate !== undefined && (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100)) {
    return err(
      new DomainError('INVALID_VAT_RATE', 'Menu item vatRate must be between 0 and 100.', 400),
    );
  }
  return ok(undefined);
}

function normalizeOptionalTrimmed(value?: string | null): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function validateCatalogItemPatch(input: {
  readonly categoryId?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly basePrice?: number;
  readonly vatRate?: number;
  readonly imageUrl?: string | null;
  readonly allergenFlags?: readonly string[];
  readonly ingredientTags?: readonly string[];
  readonly kdsTarget?: KdsRoutingTarget;
  readonly isActive?: boolean;
}): Result<NormalizedCatalogItemPatch> {
  if (input.name !== undefined && input.name.trim().length < 2) {
    return err(
      new DomainError('INVALID_ITEM_NAME', 'Menu item name must be at least 2 characters.', 400),
    );
  }
  const numCheck = validatePatchNumbers(input.basePrice, input.vatRate);
  if (!numCheck.ok) return numCheck;

  return ok({
    categoryId: input.categoryId,
    name: input.name?.trim() || undefined,
    description: normalizeOptionalTrimmed(input.description),
    basePrice: input.basePrice !== undefined ? input.basePrice.toFixed(2) : undefined,
    vatRate: input.vatRate !== undefined ? input.vatRate.toFixed(2) : undefined,
    imageUrl: normalizeOptionalTrimmed(input.imageUrl),
    allergenFlags: input.allergenFlags ? normalizeAllergenFlags(input.allergenFlags) : undefined,
    ingredientTags: input.ingredientTags
      ? normalizeIngredientTags(input.ingredientTags)
      : undefined,
    kdsTarget: input.kdsTarget,
    isActive: input.isActive,
  });
}

export interface NormalizedItemModifier {
  readonly id?: string;
  readonly name: string;
  readonly extraPrice: number;
}

export function validateAndNormalizeModifiers(
  modifiers: readonly {
    readonly id?: string;
    readonly name: string;
    readonly extraPrice: number;
  }[],
): Result<NormalizedItemModifier[]> {
  const seenNames = new Set<string>();
  const normalized: NormalizedItemModifier[] = [];

  for (const mod of modifiers) {
    const cleanName = mod.name.trim();
    if (!cleanName) {
      return err(new DomainError('INVALID_MODIFIER_NAME', 'Modifier name cannot be empty.', 400));
    }
    const lowerKey = cleanName.toLowerCase();
    if (seenNames.has(lowerKey)) {
      return err(
        new DomainError(
          'DUPLICATE_MODIFIER',
          `Duplicate modifier option "${cleanName}" on the same menu item.`,
          409,
        ),
      );
    }
    if (!Number.isFinite(mod.extraPrice) || mod.extraPrice < 0) {
      return err(
        new DomainError(
          'INVALID_MODIFIER_PRICE',
          `Modifier "${cleanName}" cannot have a negative extraPrice.`,
          400,
        ),
      );
    }
    seenNames.add(lowerKey);
    normalized.push({
      id: mod.id,
      name: cleanName,
      extraPrice: Number(mod.extraPrice.toFixed(2)),
    });
  }

  return ok(normalized);
}

// Evaluates whether a menu item is visible in a branch menu under OPT_OUT_DEFAULT or OPT_IN_ONLY mode
export function isItemVisibleInBranchCatalog(params: {
  readonly branchId: string;
  readonly catalogSelectionMode: CatalogSelectionMode;
  readonly itemBranchId: string | null;
  readonly isItemActive?: boolean;
  readonly override?: {
    readonly isIncluded: boolean;
    readonly isAvailable: boolean;
  };
}): boolean {
  if (params.isItemActive === false) return false;
  if (params.itemBranchId !== null && params.itemBranchId !== params.branchId) return false;
  if (params.override && !params.override.isAvailable) return false;

  if (params.catalogSelectionMode === 'OPT_IN_ONLY') {
    return params.itemBranchId === params.branchId || Boolean(params.override?.isIncluded);
  }
  return params.override ? params.override.isIncluded : true;
}

export function computeEffectiveItemPrice(
  basePrice: number,
  priceOverride?: number | string | null,
): number {
  if (priceOverride === null || priceOverride === undefined) {
    return Number(basePrice.toFixed(2));
  }
  const parsed =
    typeof priceOverride === 'string' ? Number.parseFloat(priceOverride) : priceOverride;
  return Number.isFinite(parsed) ? Number(parsed.toFixed(2)) : Number(basePrice.toFixed(2));
}
