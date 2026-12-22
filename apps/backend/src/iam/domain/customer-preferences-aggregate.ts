import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { ok, type Result } from '@/core/domain/result';
import type {
  CustomerAddressDeletedPayload,
  CustomerAddressSavedPayload,
  CustomerFavoriteToggledPayload,
  CustomerSearchSavedPayload,
} from '@/iam/domain/iam-events';

export interface CustomerPreferencesState {
  userId: string;
  savedAddressCount: number;
}

// Event-sourced Aggregate Root governing customer delivery addresses, saved searches, and favorites
export class CustomerPreferencesAggregate extends AggregateRoot<CustomerPreferencesState> {
  private constructor(userId: string, state: CustomerPreferencesState) {
    super(userId, 'CustomerPreferencesAggregate', state);
  }

  // Creates an empty aggregate instance prior to rehydrating history from PgEventStore
  public static empty(userId: string): CustomerPreferencesAggregate {
    return new CustomerPreferencesAggregate(userId, {
      userId,
      savedAddressCount: 0,
    });
  }

  // Initializes a new customer preferences aggregate when no prior event stream exists
  public static forCustomer(userId: string): Result<CustomerPreferencesAggregate> {
    return ok(CustomerPreferencesAggregate.empty(userId));
  }

  // Captures a periodic memento snapshot every 10 events to bound stream replay length
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 10 === 0;
  }

  // Records a new delivery address and marks it default if requested
  public addAddress(
    addressId: string,
    params: {
      readonly label: string;
      readonly recipientName: string;
      readonly city: string;
      readonly county?: string | null;
      readonly postcodeSector: string;
      readonly streetAddress: string;
      readonly isDefault: boolean;
    },
    metadata: EventMetadata,
  ): Result<void> {
    this.raiseEvent<CustomerAddressSavedPayload>(
      'CustomerAddressSaved',
      {
        userId: this.id,
        addressId,
        label: params.label.trim(),
        recipientName: params.recipientName.trim(),
        city: params.city.trim(),
        county: params.county?.trim() || null,
        postcodeSector: params.postcodeSector.trim().toUpperCase(),
        streetAddress: params.streetAddress.trim(),
        isDefault: params.isDefault,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Soft-deletes a saved delivery address by ID
  public removeAddress(addressId: string, metadata: EventMetadata): Result<void> {
    this.raiseEvent<CustomerAddressDeletedPayload>(
      'CustomerAddressDeleted',
      {
        userId: this.id,
        addressId,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Records or refreshes a recent customer search/location filter
  public recordSavedSearch(
    params: {
      readonly searchType: string;
      readonly queryText: string;
      readonly city?: string | null;
      readonly county?: string | null;
      readonly postcodeSector?: string | null;
      readonly tag?: string | null;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const cleanQuery = params.queryText.trim();
    const cleanTag = params.tag?.trim() || null;
    const cleanCity = params.city?.trim() || null;
    const cleanCounty = params.county?.trim() || null;
    const cleanPostcode = params.postcodeSector?.trim().toUpperCase() || null;

    if (!cleanQuery && !cleanTag && !cleanCity && !cleanCounty && !cleanPostcode) {
      return ok(undefined);
    }

    this.raiseEvent<CustomerSearchSavedPayload>(
      'CustomerSearchSaved',
      {
        userId: this.id,
        searchType: params.searchType,
        queryText: cleanQuery || cleanTag || cleanCity || cleanPostcode || 'Search',
        city: cleanCity,
        county: cleanCounty,
        postcodeSector: cleanPostcode,
        tag: cleanTag,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Toggles or merges a customer favorite across BRAND, BRANCH, or DISH targets
  public toggleFavorite(
    params: {
      readonly targetType: 'BRAND' | 'BRANCH' | 'DISH';
      readonly targetId: string;
      readonly titleSnapshot: string;
      readonly subtitleSnapshot?: string | null;
      readonly imageUrlSnapshot?: string | null;
      readonly brandHandle?: string | null;
      readonly branchId?: string | null;
      readonly cityKey?: string | null;
      readonly branchKey?: string | null;
      readonly removeIfExists: boolean;
    },
    metadata: EventMetadata,
  ): Result<void> {
    this.raiseEvent<CustomerFavoriteToggledPayload>(
      'CustomerFavoriteToggled',
      {
        userId: this.id,
        targetType: params.targetType,
        targetId: params.targetId,
        titleSnapshot: params.titleSnapshot.trim(),
        subtitleSnapshot: params.subtitleSnapshot?.trim() || null,
        imageUrlSnapshot: params.imageUrlSnapshot?.trim() || null,
        brandHandle: params.brandHandle?.trim() || null,
        branchId: params.branchId ?? null,
        cityKey: params.cityKey?.trim() || null,
        branchKey: params.branchKey?.trim() || null,
        removeIfExists: params.removeIfExists,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Applies domain events to maintain aggregate state and version consistency
  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'CustomerAddressSaved') {
      this.state.savedAddressCount += 1;
    } else if (event.eventType === 'CustomerAddressDeleted') {
      this.state.savedAddressCount = Math.max(0, this.state.savedAddressCount - 1);
    }
  }

  public get snapshot(): Readonly<CustomerPreferencesState> {
    return this.state;
  }
}
