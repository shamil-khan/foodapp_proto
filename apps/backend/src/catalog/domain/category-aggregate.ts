import type { BrandMenuUpdatedPayload } from '@/catalog/domain/catalog-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CategoryAggregateState {
  id: string;
  brandId: string;
  name: string;
  sortWeight: number;
  isDeleted: boolean;
}

const INITIAL_CATEGORY_STATE: CategoryAggregateState = {
  id: '',
  brandId: '',
  name: '',
  sortWeight: 10,
  isDeleted: false,
};

interface CategoryStateDelta {
  readonly brandId?: string;
  readonly name?: string;
  readonly sortWeight?: number;
  readonly isDeleted?: boolean;
}

/**
 * DDD Aggregate Root for brand-level menu categories.
 * Applies state transitions inside `apply(event)` while emitting clean `BrandMenuUpdated`
 * integration payloads without leaking internal state deltas.
 */
export class CategoryAggregate extends AggregateRoot<CategoryAggregateState> {
  private pendingDelta: CategoryStateDelta | null = null;

  private constructor(
    id: string,
    state: CategoryAggregateState = structuredClone(INITIAL_CATEGORY_STATE),
  ) {
    super(id, 'CategoryAggregate', state);
  }

  public static fromState(
    id: string,
    state: CategoryAggregateState,
    version: number,
  ): CategoryAggregate {
    const agg = new CategoryAggregate(id, structuredClone(state));
    agg._version = version;
    return agg;
  }

  public static create(
    id: string,
    params: {
      readonly brandId: string;
      readonly name: string;
      readonly sortWeight?: number;
    },
    metadata: EventMetadata,
  ): Result<CategoryAggregate> {
    const cleanName = params.name.trim();
    if (cleanName.length < 2) {
      return err(
        new DomainError(
          'INVALID_CATEGORY_NAME',
          'Category name must be at least 2 characters.',
          400,
        ),
      );
    }

    const agg = new CategoryAggregate(id);
    agg.emitBrandUpdated(
      {
        brandId: params.brandId,
        name: cleanName,
        sortWeight: params.sortWeight ?? 10,
        isDeleted: false,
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
      readonly name?: string;
      readonly sortWeight?: number;
    },
    metadata: EventMetadata,
  ): Result<void> {
    let nextName: string | undefined;
    if (patch.name !== undefined) {
      const cleanName = patch.name.trim();
      if (cleanName.length < 2) {
        return err(
          new DomainError(
            'INVALID_CATEGORY_NAME',
            'Category name must be at least 2 characters.',
            400,
          ),
        );
      }
      nextName = cleanName;
    }

    this.emitBrandUpdated(
      {
        name: nextName,
        sortWeight: patch.sortWeight,
      },
      metadata,
    );
    return ok(undefined);
  }

  public softDelete(hasActiveItems: boolean, metadata: EventMetadata): Result<void> {
    if (hasActiveItems) {
      return err(
        new DomainError(
          'CATEGORY_IN_USE',
          'Cannot delete category while active menu items belong to it.',
          409,
        ),
      );
    }
    this.emitBrandUpdated(
      {
        isDeleted: true,
      },
      metadata,
    );
    return ok(undefined);
  }

  private emitBrandUpdated(delta: CategoryStateDelta, metadata: EventMetadata): void {
    const targetBrandId = delta.brandId ?? this.state.brandId;
    this.pendingDelta = delta;
    this.raiseEvent<BrandMenuUpdatedPayload>(
      'BrandMenuUpdated',
      {
        brandId: targetBrandId,
        categoryId: this.id,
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
    if (delta.brandId !== undefined) this.state.brandId = delta.brandId;
    if (delta.name !== undefined) this.state.name = delta.name;
    if (delta.sortWeight !== undefined) this.state.sortWeight = delta.sortWeight;
    if (delta.isDeleted !== undefined) this.state.isDeleted = delta.isDeleted;
  }

  public get snapshot(): Readonly<CategoryAggregateState> {
    return this.state;
  }
}
