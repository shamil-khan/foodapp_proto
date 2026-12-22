import type {
  CategoryDeletedPayload,
  CategoryUpsertedPayload,
} from '@/catalog/domain/catalog-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CategoryAggregateState {
  brandId: string;
  name: string;
  sortWeight: number;
  isDeleted: boolean;
  isNew: boolean;
}

const INITIAL_CATEGORY_STATE: CategoryAggregateState = {
  brandId: '',
  name: '',
  sortWeight: 0,
  isDeleted: false,
  isNew: false,
};

// Event-sourced Aggregate Root governing brand menu categories
export class CategoryAggregate extends AggregateRoot<CategoryAggregateState> {
  private constructor(
    id: string,
    state: CategoryAggregateState = structuredClone(INITIAL_CATEGORY_STATE),
  ) {
    super(id, 'CategoryAggregate', state);
  }

  public static empty(id: string): CategoryAggregate {
    return new CategoryAggregate(id);
  }

  public static fromSnapshot(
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
    const trimmed = params.name.trim();
    if (trimmed.length < 2) {
      return err(
        new DomainError(
          'INVALID_CATEGORY_NAME',
          'Category name must be at least 2 characters.',
          400,
        ),
      );
    }

    const agg = new CategoryAggregate(id);
    agg.raiseEvent<CategoryUpsertedPayload>(
      'CategoryUpserted',
      {
        categoryId: id,
        brandId: params.brandId,
        name: trimmed,
        sortWeight: params.sortWeight ?? 0,
        isNew: true,
      },
      metadata,
    );
    return ok(agg);
  }

  public updateDetails(
    params: {
      readonly name?: string;
      readonly sortWeight?: number;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('CATEGORY_DELETED', 'Cannot update a deleted category.', 409));
    }

    const nextName = params.name !== undefined ? params.name.trim() : this.state.name;
    if (nextName.length < 2) {
      return err(
        new DomainError(
          'INVALID_CATEGORY_NAME',
          'Category name must be at least 2 characters.',
          400,
        ),
      );
    }

    this.raiseEvent<CategoryUpsertedPayload>(
      'CategoryUpserted',
      {
        categoryId: this.id,
        brandId: this.state.brandId,
        name: nextName,
        sortWeight: params.sortWeight ?? this.state.sortWeight,
        isNew: false,
      },
      metadata,
    );
    return ok(undefined);
  }

  public markDeleted(metadata: EventMetadata): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('ALREADY_DELETED', 'Category is already deleted.', 409));
    }

    this.raiseEvent<CategoryDeletedPayload>(
      'CategoryDeleted',
      {
        categoryId: this.id,
        brandId: this.state.brandId,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'CategoryUpserted': {
        const p = event.payload as CategoryUpsertedPayload;
        this.state.brandId = p.brandId;
        this.state.name = p.name;
        this.state.sortWeight = p.sortWeight;
        this.state.isDeleted = false;
        this.state.isNew = p.isNew;
        break;
      }
      case 'CategoryDeleted': {
        this.state.isDeleted = true;
        break;
      }
    }
  }

  public get snapshot(): Readonly<CategoryAggregateState> {
    return this.state;
  }

  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
