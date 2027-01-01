import type {
  BrandDiscountPresetCreatedPayload,
  BrandDiscountPresetDeletedPayload,
  BrandDiscountPresetUpdatedPayload,
  DiscountPresetType,
} from '@/catalog/domain/catalog-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { formatMoney, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface BrandDiscountPresetState {
  id: string;
  brandId: string;
  label: string;
  discountType: DiscountPresetType;
  discountValue: string;
  isActive: boolean;
  sortOrder: number;
  isDeleted: boolean;
}

const INITIAL_PRESET_STATE: BrandDiscountPresetState = {
  id: '',
  brandId: '',
  label: '',
  discountType: 'PERCENTAGE',
  discountValue: '0.00',
  isActive: true,
  sortOrder: 10,
  isDeleted: false,
};

// Event-sourced Aggregate Root governing quick POS floor discount presets for a brand
export class BrandDiscountPresetAggregate extends AggregateRoot<BrandDiscountPresetState> {
  private constructor(
    id: string,
    state: BrandDiscountPresetState = structuredClone(INITIAL_PRESET_STATE),
  ) {
    super(id, 'BrandDiscountPresetAggregate', state);
  }

  public static empty(id: string): BrandDiscountPresetAggregate {
    return new BrandDiscountPresetAggregate(id);
  }

  public static fromSnapshot(
    id: string,
    state: BrandDiscountPresetState,
  ): BrandDiscountPresetAggregate {
    return new BrandDiscountPresetAggregate(id, structuredClone(state));
  }

  private static validateValue(type: DiscountPresetType, value: string): Result<string> {
    const rounded = roundMoney(value);
    if (rounded.lte(0)) {
      return err(
        new DomainError('INVALID_DISCOUNT_VALUE', 'Discount value must be greater than 0.', 400),
      );
    }
    if (type === 'PERCENTAGE' && rounded.gt(100)) {
      return err(
        new DomainError(
          'INVALID_DISCOUNT_VALUE',
          'Percentage discount preset cannot exceed 100%.',
          400,
        ),
      );
    }
    return ok(formatMoney(rounded));
  }

  public static create(
    presetId: string,
    params: {
      readonly brandId: string;
      readonly label: string;
      readonly discountType: DiscountPresetType;
      readonly discountValue: string;
      readonly sortOrder?: number;
    },
    metadata: EventMetadata,
  ): Result<BrandDiscountPresetAggregate> {
    const cleanLabel = params.label.trim();
    if (cleanLabel.length < 2) {
      return err(
        new DomainError('INVALID_PRESET_LABEL', 'Preset label must be at least 2 characters.', 400),
      );
    }
    const valRes = BrandDiscountPresetAggregate.validateValue(
      params.discountType,
      params.discountValue,
    );
    if (!valRes.ok) return valRes;

    const agg = new BrandDiscountPresetAggregate(presetId);
    agg.raiseEvent<BrandDiscountPresetCreatedPayload>(
      'BrandDiscountPresetCreated',
      {
        presetId,
        brandId: params.brandId,
        label: cleanLabel,
        discountType: params.discountType,
        discountValue: valRes.value,
        sortOrder: params.sortOrder ?? 10,
      },
      metadata,
    );
    return ok(agg);
  }

  public update(
    params: {
      readonly label?: string;
      readonly discountType?: DiscountPresetType;
      readonly discountValue?: string;
      readonly isActive?: boolean;
      readonly sortOrder?: number;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('PRESET_NOT_FOUND', 'Discount preset not found.', 404));
    }
    const nextLabel = params.label !== undefined ? params.label.trim() : this.state.label;
    if (nextLabel.length < 2) {
      return err(
        new DomainError('INVALID_PRESET_LABEL', 'Preset label must be at least 2 characters.', 400),
      );
    }
    const nextType = params.discountType ?? this.state.discountType;
    const valRes = BrandDiscountPresetAggregate.validateValue(
      nextType,
      params.discountValue ?? this.state.discountValue,
    );
    if (!valRes.ok) return valRes;

    this.raiseEvent<BrandDiscountPresetUpdatedPayload>(
      'BrandDiscountPresetUpdated',
      {
        presetId: this.id,
        brandId: this.state.brandId,
        label: nextLabel,
        discountType: nextType,
        discountValue: valRes.value,
        isActive: params.isActive ?? this.state.isActive,
        sortOrder: params.sortOrder ?? this.state.sortOrder,
      },
      metadata,
    );
    return ok(undefined);
  }

  public softDelete(metadata: EventMetadata): Result<void> {
    if (this.state.isDeleted) {
      return ok(undefined);
    }
    this.raiseEvent<BrandDiscountPresetDeletedPayload>(
      'BrandDiscountPresetDeleted',
      {
        presetId: this.id,
        brandId: this.state.brandId,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'BrandDiscountPresetCreated': {
        const p = event.payload as BrandDiscountPresetCreatedPayload;
        this.state.id = p.presetId;
        this.state.brandId = p.brandId;
        this.state.label = p.label;
        this.state.discountType = p.discountType;
        this.state.discountValue = p.discountValue;
        this.state.isActive = true;
        this.state.sortOrder = p.sortOrder;
        this.state.isDeleted = false;
        break;
      }
      case 'BrandDiscountPresetUpdated': {
        const p = event.payload as BrandDiscountPresetUpdatedPayload;
        this.state.label = p.label;
        this.state.discountType = p.discountType;
        this.state.discountValue = p.discountValue;
        this.state.isActive = p.isActive;
        this.state.sortOrder = p.sortOrder;
        break;
      }
      case 'BrandDiscountPresetDeleted': {
        this.state.isDeleted = true;
        break;
      }
    }
  }

  public get snapshot(): Readonly<BrandDiscountPresetState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
