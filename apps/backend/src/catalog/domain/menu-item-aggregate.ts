import type { KdsRoutingTarget, MenuSelectionMode, PriceApprovalStatus } from '@foodapp/db';
import {
  type NormalizedItemModifier,
  validateAndNormalizeModifiers,
  validateMenuItemDraft,
  validateMenuItemPatch,
} from '@/catalog/domain/catalog-entities';
import type {
  BranchMenuUpdatedPayload,
  BrandMenuUpdatedPayload,
} from '@/catalog/domain/catalog-events';
import {
  type PricingPolicyConfig,
  resolveMenuPricingStrategy,
} from '@/catalog/domain/pricing-workflow';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface BranchOverrideProposalOutcome {
  readonly branchId: string;
  readonly defaultIncluded: boolean;
  readonly isIncluded?: boolean;
  readonly isAvailable?: boolean;
  readonly hasPriceChange: boolean;
  readonly approvalStatus: PriceApprovalStatus;
  readonly priceOverride: number | null;
  readonly pendingPriceOverride: number | null;
}

export interface MenuItemAggregateState {
  id: string;
  brandId: string;
  categoryId: string;
  branchId: string | null;
  name: string;
  description: string | null;
  basePrice: number;
  vatRate: number;
  imageUrl: string | null;
  allergenFlags: string[];
  ingredientTags: string[];
  kdsTarget: KdsRoutingTarget;
  isActive: boolean;
  isDeleted: boolean;
  modifiers: NormalizedItemModifier[];
}

const INITIAL_MENU_ITEM_STATE: MenuItemAggregateState = {
  id: '',
  brandId: '',
  categoryId: '',
  branchId: null,
  name: '',
  description: null,
  basePrice: 0,
  vatRate: 20,
  imageUrl: null,
  allergenFlags: [],
  ingredientTags: [],
  kdsTarget: 'KITCHEN_SCREEN',
  isActive: true,
  isDeleted: false,
  modifiers: [],
};

type MenuItemStateDelta = Partial<Omit<MenuItemAggregateState, 'id'>>;

/**
 * DDD Aggregate Root for brand-wide and branch-local menu items.
 * Applies state transitions inside `apply(event)` while emitting clean `BrandMenuUpdated`
 * or `BranchMenuUpdated` integration payloads without internal delta fields.
 */
export class MenuItemAggregate extends AggregateRoot<MenuItemAggregateState> {
  private pendingDelta: MenuItemStateDelta | null = null;

  private constructor(
    id: string,
    state: MenuItemAggregateState = structuredClone(INITIAL_MENU_ITEM_STATE),
  ) {
    super(id, 'MenuItemAggregate', state);
  }

  public static fromState(
    id: string,
    state: MenuItemAggregateState,
    version: number,
  ): MenuItemAggregate {
    const agg = new MenuItemAggregate(id, structuredClone(state));
    agg._version = version;
    return agg;
  }

  public static create(
    id: string,
    params: {
      readonly brandId: string;
      readonly categoryId: string;
      readonly branchId?: string | null;
      readonly name: string;
      readonly description?: string | null;
      readonly basePrice: number;
      readonly vatRate?: number;
      readonly imageUrl?: string | null;
      readonly allergenFlags?: readonly string[];
      readonly ingredientTags?: readonly string[];
      readonly kdsTarget?: KdsRoutingTarget;
    },
    metadata: EventMetadata,
  ): Result<MenuItemAggregate> {
    const draftRes = validateMenuItemDraft(params);
    if (!draftRes.ok) return draftRes;
    const draft = draftRes.value;
    const branchId = params.branchId ?? null;

    const agg = new MenuItemAggregate(id);
    agg.emitChangeEvent(
      {
        brandId: params.brandId,
        categoryId: params.categoryId,
        branchId,
        name: draft.name,
        description: draft.description,
        basePrice: draft.basePrice,
        vatRate: draft.vatRate,
        imageUrl: draft.imageUrl,
        allergenFlags: draft.allergenFlags,
        ingredientTags: draft.ingredientTags,
        kdsTarget: draft.kdsTarget,
        isActive: true,
        isDeleted: false,
        modifiers: [],
      },
      {
        ...metadata,
        brandId: params.brandId,
      },
    );
    return ok(agg);
  }

  public updateDetails(
    patch: {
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
      readonly expectedRowVersion?: number;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (patch.expectedRowVersion !== undefined && this._version !== patch.expectedRowVersion) {
      return err(
        new DomainError(
          'CONCURRENCY_CONFLICT',
          'Menu item was modified by another user or does not exist.',
          409,
        ),
      );
    }

    const patchRes = validateMenuItemPatch(patch);
    if (!patchRes.ok) return patchRes;
    const normalized = patchRes.value;

    const delta: MenuItemStateDelta = {
      ...(normalized.categoryId !== undefined
        ? {
            categoryId: normalized.categoryId,
          }
        : {}),
      ...(normalized.name !== undefined
        ? {
            name: normalized.name,
          }
        : {}),
      ...(normalized.description !== undefined
        ? {
            description: normalized.description,
          }
        : {}),
      ...(normalized.basePrice !== undefined
        ? {
            basePrice: Number.parseFloat(normalized.basePrice),
          }
        : {}),
      ...(normalized.vatRate !== undefined
        ? {
            vatRate: Number.parseFloat(normalized.vatRate),
          }
        : {}),
      ...(normalized.imageUrl !== undefined
        ? {
            imageUrl: normalized.imageUrl,
          }
        : {}),
      ...(normalized.allergenFlags !== undefined
        ? {
            allergenFlags: normalized.allergenFlags,
          }
        : {}),
      ...(normalized.ingredientTags !== undefined
        ? {
            ingredientTags: normalized.ingredientTags,
          }
        : {}),
      ...(normalized.kdsTarget !== undefined
        ? {
            kdsTarget: normalized.kdsTarget,
          }
        : {}),
      ...(normalized.isActive !== undefined
        ? {
            isActive: normalized.isActive,
          }
        : {}),
    };

    this.emitChangeEvent(delta, metadata);
    return ok(undefined);
  }

  public replaceModifiers(
    modifiers: readonly {
      readonly id?: string;
      readonly name: string;
      readonly extraPrice: number;
    }[],
    metadata: EventMetadata,
  ): Result<readonly NormalizedItemModifier[]> {
    const modsRes = validateAndNormalizeModifiers(modifiers);
    if (!modsRes.ok) return modsRes;

    this.emitChangeEvent(
      {
        modifiers: modsRes.value,
      },
      metadata,
    );
    return ok(this.state.modifiers);
  }

  public softDelete(metadata: EventMetadata): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item already deleted.', 404));
    }
    this.emitChangeEvent(
      {
        isDeleted: true,
        isActive: false,
      },
      metadata,
    );
    return ok(undefined);
  }

  public evaluateBranchOverride(
    params: {
      readonly branchId: string;
      readonly menuSelectionMode: MenuSelectionMode;
      readonly policy: PricingPolicyConfig;
      readonly canApproveDirectly: boolean;
      readonly isIncluded?: boolean;
      readonly isAvailable?: boolean;
      readonly proposedPrice?: number | null;
    },
    metadata: EventMetadata,
  ): Result<BranchOverrideProposalOutcome> {
    const defaultIncluded =
      this.state.branchId === params.branchId || params.menuSelectionMode === 'ALL_BRAND_ITEMS';

    if (params.proposedPrice === undefined) {
      this.raiseBranchUpdated(params.branchId, metadata);
      return ok({
        branchId: params.branchId,
        defaultIncluded,
        isIncluded: params.isIncluded,
        isAvailable: params.isAvailable,
        hasPriceChange: false,
        approvalStatus: 'NONE',
        priceOverride: null,
        pendingPriceOverride: null,
      });
    }

    if (params.proposedPrice === null) {
      if (params.policy.menuPricingMode === 'CENTRAL_LOCKED' && !params.canApproveDirectly) {
        return err(
          new DomainError(
            'PRICING_LOCKED',
            'Brand pricing policy is CENTRAL_LOCKED; clearing branch price overrides is not permitted.',
            403,
          ),
        );
      }
      this.raiseBranchUpdated(params.branchId, metadata);
      return ok({
        branchId: params.branchId,
        defaultIncluded,
        isIncluded: params.isIncluded,
        isAvailable: params.isAvailable,
        hasPriceChange: true,
        approvalStatus: 'NONE',
        priceOverride: null,
        pendingPriceOverride: null,
      });
    }

    const strategy = resolveMenuPricingStrategy(params.policy.menuPricingMode);
    const decision = strategy.evaluatePriceProposal({
      basePrice: this.state.basePrice,
      proposedPrice: params.proposedPrice,
      policy: params.policy,
      canApproveDirectly: params.canApproveDirectly,
    });
    if (!decision.ok) return decision;

    this.raiseBranchUpdated(params.branchId, metadata);
    return ok({
      branchId: params.branchId,
      defaultIncluded,
      isIncluded: params.isIncluded,
      isAvailable: params.isAvailable,
      hasPriceChange: true,
      ...decision.value,
    });
  }

  public reviewBranchPriceOverride(
    params: {
      readonly branchId: string;
      readonly currentStatus: PriceApprovalStatus;
      readonly pendingPriceOverride: string | null;
      readonly decision: 'APPROVED' | 'REJECTED';
      readonly reviewNote?: string;
    },
    metadata: EventMetadata,
  ): Result<{
    readonly priceOverride?: string;
    readonly approvalStatus: 'APPROVED' | 'REJECTED';
    readonly reviewNote: string | null;
  }> {
    if (params.currentStatus !== 'PENDING' || params.pendingPriceOverride === null) {
      return err(
        new DomainError(
          'NO_PENDING_OVERRIDE',
          'No pending price override found for this item.',
          404,
        ),
      );
    }

    this.raiseBranchUpdated(params.branchId, metadata);
    return ok({
      priceOverride: params.decision === 'APPROVED' ? params.pendingPriceOverride : undefined,
      approvalStatus: params.decision,
      reviewNote: params.reviewNote?.trim() ?? null,
    });
  }

  private emitChangeEvent(delta: MenuItemStateDelta, metadata: EventMetadata): void {
    const targetBranchId = delta.branchId !== undefined ? delta.branchId : this.state.branchId;
    const targetBrandId = delta.brandId ?? this.state.brandId;
    this.pendingDelta = delta;

    if (targetBranchId) {
      this.raiseBranchUpdated(targetBranchId, metadata, targetBrandId);
      return;
    }
    this.raiseEvent<BrandMenuUpdatedPayload>(
      'BrandMenuUpdated',
      {
        brandId: targetBrandId,
        menuItemId: this.id,
      },
      {
        ...metadata,
        brandId: targetBrandId,
      },
    );
  }

  private raiseBranchUpdated(
    branchId: string,
    metadata: EventMetadata,
    brandIdOverride?: string,
  ): void {
    const targetBrandId = brandIdOverride ?? this.state.brandId;
    this.raiseEvent<BranchMenuUpdatedPayload>(
      'BranchMenuUpdated',
      {
        branchId,
        brandId: targetBrandId,
        menuItemId: this.id,
      },
      {
        ...metadata,
        brandId: targetBrandId,
      },
    );
  }

  protected apply(_event: DomainEvent<unknown>): void {
    const delta = this.pendingDelta;
    this.pendingDelta = null;
    if (!delta) return;

    this.state.id = this.id;
    Object.assign(this.state, delta);
  }

  public get snapshot(): Readonly<MenuItemAggregateState> {
    return this.state;
  }
}
