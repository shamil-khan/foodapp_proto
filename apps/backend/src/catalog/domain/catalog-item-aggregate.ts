import * as crypto from 'node:crypto';
import type { PriceApprovalStatus } from '@foodapp/db';
import type {
  BranchCatalogOverrideOutcome,
  BranchCatalogOverrideReviewedPayload,
  BranchCatalogOverrideUpsertedPayload,
  CatalogItemDeletedPayload,
  CatalogItemUpsertedPayload,
  ItemModifierEntry,
  ItemModifiersReplacedPayload,
  KdsRoutingTarget,
  ResolvedItemModifier,
} from '@/catalog/domain/catalog-events';
import {
  type PricingPolicyConfig,
  resolveMenuPricingStrategy,
} from '@/catalog/domain/pricing-workflow';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CatalogItemAggregateState {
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
  isNew: boolean;
  rowVersion?: number;
  modifiers: ItemModifierEntry[];
}

const INITIAL_ITEM_STATE: CatalogItemAggregateState = {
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
  isNew: false,
  modifiers: [],
};

// Event-sourced Aggregate Root governing menu items, modifier lists, and branch price overrides
export class CatalogItemAggregate extends AggregateRoot<CatalogItemAggregateState> {
  private constructor(
    id: string,
    state: CatalogItemAggregateState = structuredClone(INITIAL_ITEM_STATE),
  ) {
    super(id, 'CatalogItemAggregate', state);
  }

  public static empty(id: string): CatalogItemAggregate {
    return new CatalogItemAggregate(id);
  }

  public static fromSnapshot(
    id: string,
    state: CatalogItemAggregateState,
    version: number,
  ): CatalogItemAggregate {
    const agg = new CatalogItemAggregate(id, structuredClone(state));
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
      readonly isActive?: boolean;
    },
    metadata: EventMetadata,
  ): Result<CatalogItemAggregate> {
    if (params.basePrice < 0) {
      return err(new DomainError('INVALID_PRICE', 'Base price cannot be negative.', 400));
    }

    const agg = new CatalogItemAggregate(id);
    agg.raiseEvent<CatalogItemUpsertedPayload>(
      'CatalogItemUpserted',
      {
        catalogItemId: id,
        brandId: params.brandId,
        categoryId: params.categoryId,
        branchId: params.branchId ?? null,
        name: params.name.trim(),
        description: params.description ?? null,
        basePrice: params.basePrice,
        vatRate: params.vatRate ?? 20,
        imageUrl: params.imageUrl ?? null,
        allergenFlags: Array.from(params.allergenFlags ?? []),
        ingredientTags: Array.from(params.ingredientTags ?? []),
        kdsTarget: params.kdsTarget ?? 'KITCHEN_SCREEN',
        isActive: params.isActive ?? true,
        isNew: true,
      },
      metadata,
    );
    return ok(agg);
  }

  public updateDetails(
    params: {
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
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('ITEM_DELETED', 'Cannot update a deleted menu item.', 409));
    }
    if (params.basePrice !== undefined && params.basePrice < 0) {
      return err(new DomainError('INVALID_PRICE', 'Base price cannot be negative.', 400));
    }

    this.raiseEvent<CatalogItemUpsertedPayload>(
      'CatalogItemUpserted',
      {
        catalogItemId: this.id,
        brandId: this.state.brandId,
        categoryId: params.categoryId ?? this.state.categoryId,
        branchId: this.state.branchId,
        name: params.name !== undefined ? params.name.trim() : this.state.name,
        description: params.description !== undefined ? params.description : this.state.description,
        basePrice: params.basePrice ?? this.state.basePrice,
        vatRate: params.vatRate ?? this.state.vatRate,
        imageUrl: params.imageUrl !== undefined ? params.imageUrl : this.state.imageUrl,
        allergenFlags:
          params.allergenFlags !== undefined
            ? Array.from(params.allergenFlags)
            : Array.from(this.state.allergenFlags),
        ingredientTags:
          params.ingredientTags !== undefined
            ? Array.from(params.ingredientTags)
            : Array.from(this.state.ingredientTags),
        kdsTarget: params.kdsTarget ?? this.state.kdsTarget,
        isActive: params.isActive ?? this.state.isActive,
        isNew: false,
      },
      metadata,
    );
    return ok(undefined);
  }

  public replaceModifiers(
    modifiers: readonly ItemModifierEntry[],
    metadata: EventMetadata,
  ): Result<readonly ResolvedItemModifier[]> {
    if (this.state.isDeleted) {
      return err(
        new DomainError('ITEM_DELETED', 'Cannot update modifiers on a deleted item.', 409),
      );
    }
    const resolvedModifiers: ResolvedItemModifier[] = [];
    for (const m of modifiers) {
      if (m.extraPrice < 0) {
        return err(
          new DomainError('INVALID_PRICE', 'Modifier extraPrice cannot be negative.', 400),
        );
      }
      resolvedModifiers.push({
        id: m.id ?? crypto.randomUUID(),
        name: m.name,
        extraPrice: m.extraPrice,
      });
    }

    this.raiseEvent<ItemModifiersReplacedPayload>(
      'ItemModifiersReplaced',
      {
        catalogItemId: this.id,
        brandId: this.state.brandId,
        branchId: this.state.branchId,
        modifiers: resolvedModifiers,
      },
      metadata,
    );
    return ok(resolvedModifiers);
  }

  public requestBranchOverride(
    params: {
      readonly branchId: string;
      readonly defaultIncluded: boolean;
      readonly isIncluded?: boolean;
      readonly isAvailable?: boolean;
      readonly priceOverride?: number | null;
      readonly policy: PricingPolicyConfig;
      readonly canApproveDirectly: boolean;
    },
    metadata: EventMetadata,
  ): Result<BranchCatalogOverrideOutcome> {
    if (this.state.isDeleted) {
      return err(new DomainError('ITEM_DELETED', 'Menu item not found.', 404));
    }
    if (this.state.branchId && this.state.branchId !== params.branchId) {
      return err(
        new DomainError(
          'FORBIDDEN',
          'Cannot override a local item belonging to another branch.',
          403,
        ),
      );
    }

    let approvalStatus: PriceApprovalStatus = 'NONE';
    let approvedPrice: number | null = null;
    let pendingPrice: number | null = null;

    if (params.priceOverride === null) {
      if (params.policy.menuPricingMode === 'CENTRAL_LOCKED' && !params.canApproveDirectly) {
        return err(
          new DomainError(
            'PRICING_LOCKED',
            'Brand pricing policy is CENTRAL_LOCKED; clearing branch price overrides is not permitted.',
            403,
          ),
        );
      }
    } else if (params.priceOverride !== undefined) {
      const strategy = resolveMenuPricingStrategy(params.policy.menuPricingMode);
      const evalRes = strategy.evaluatePriceProposal({
        basePrice: this.state.basePrice,
        proposedPrice: params.priceOverride,
        policy: params.policy,
        canApproveDirectly: params.canApproveDirectly,
      });
      if (!evalRes.ok) return evalRes;
      approvalStatus = evalRes.value.approvalStatus;
      approvedPrice = evalRes.value.priceOverride;
      pendingPrice = evalRes.value.pendingPriceOverride;
    }

    this.raiseEvent<BranchCatalogOverrideUpsertedPayload>(
      'BranchCatalogOverrideUpserted',
      {
        catalogItemId: this.id,
        brandId: this.state.brandId,
        branchId: params.branchId,
        defaultIncluded: params.defaultIncluded,
        isIncluded: params.isIncluded,
        isAvailable: params.isAvailable,
        hasPriceChange: params.priceOverride !== undefined,
        approvalStatus,
        priceOverride: approvedPrice,
        pendingPriceOverride: pendingPrice,
      },
      metadata,
    );

    return ok({
      approvalStatus,
    });
  }

  public reviewBranchOverride(
    params: {
      readonly branchId: string;
      readonly overrideRowId: string;
      readonly currentStatus?: PriceApprovalStatus;
      readonly currentApprovedPrice: string | null;
      readonly pendingPriceOverride: string | null;
      readonly decision: 'APPROVED' | 'REJECTED';
      readonly reviewNote?: string | null;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (
      (params.currentStatus !== undefined && params.currentStatus !== 'PENDING') ||
      params.pendingPriceOverride === null
    ) {
      return err(
        new DomainError(
          'NO_PENDING_PRICE_CHANGE',
          'No pending price change to review on this item.',
          400,
        ),
      );
    }
    const nextPriceOverride =
      params.decision === 'APPROVED'
        ? params.pendingPriceOverride
        : (params.currentApprovedPrice ?? this.state.basePrice.toFixed(2));
    this.raiseEvent<BranchCatalogOverrideReviewedPayload>(
      'BranchCatalogOverrideReviewed',
      {
        catalogItemId: this.id,
        brandId: this.state.brandId,
        branchId: params.branchId,
        overrideRowId: params.overrideRowId,
        priceOverride: nextPriceOverride,
        approvalStatus: params.decision,
        reviewNote: params.reviewNote ?? null,
      },
      metadata,
    );
    return ok(undefined);
  }

  public markDeleted(metadata: EventMetadata): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('ALREADY_DELETED', 'Menu item is already deleted.', 409));
    }
    this.raiseEvent<CatalogItemDeletedPayload>(
      'CatalogItemDeleted',
      {
        catalogItemId: this.id,
        brandId: this.state.brandId,
        branchId: this.state.branchId,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'CatalogItemUpserted': {
        const p = event.payload as CatalogItemUpsertedPayload;
        this.state.brandId = p.brandId;
        this.state.categoryId = p.categoryId;
        this.state.branchId = p.branchId;
        this.state.name = p.name;
        this.state.description = p.description;
        this.state.basePrice = p.basePrice;
        this.state.vatRate = p.vatRate;
        this.state.imageUrl = p.imageUrl;
        this.state.allergenFlags = Array.from(p.allergenFlags);
        this.state.ingredientTags = Array.from(p.ingredientTags);
        this.state.kdsTarget = p.kdsTarget;
        this.state.isActive = p.isActive;
        this.state.isDeleted = false;
        this.state.isNew = p.isNew;
        break;
      }
      case 'CatalogItemDeleted': {
        this.state.isDeleted = true;
        break;
      }
      case 'ItemModifiersReplaced': {
        const p = event.payload as ItemModifiersReplacedPayload;
        this.state.modifiers = p.modifiers.map((m) => ({
          id: m.id,
          name: m.name,
          extraPrice: m.extraPrice,
        }));
        break;
      }
      case 'BranchCatalogOverrideUpserted':
      case 'BranchCatalogOverrideReviewed':
        break;
    }
  }

  public get snapshot(): Readonly<CatalogItemAggregateState> {
    return this.state;
  }

  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
