import type {
  BrandType,
  CatalogSelectionMode,
  HomePickupPrivacyMode,
  OperationalStatus,
} from '@foodapp/db';
import { slugifyKey } from '@/brand/application/onboarding/brand-command-helpers';
import type {
  BranchCreatedPayload,
  BranchDeactivatedPayload,
  BranchRelocatedPayload,
  BranchSettingsUpdatedPayload,
  BranchStatusUpdatedPayload,
  TakeawayWhitelistReviewedPayload,
} from '@/brand/domain/brand-events';
import { resolveBrandOnboardingPolicy } from '@/brand/domain/brand-onboarding-policy';
import type { DropPointConfig, TakeawayWhitelistEntry } from '@/brand/domain/location-privacy';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface BranchAggregateState {
  id: string;
  brandId: string;
  name: string;
  branchKey: string;
  city: string;
  cityKey: string;
  county: string | null;
  servesOnline: boolean;
  brandType: BrandType;
  postcodeSector: string;
  streetAddress: string;
  areaLocality: string | null;
  latitude: string | null;
  longitude: string | null;
  contactPersonName: string;
  contactPersonPhone: string;
  contactPersonEmail: string | null;
  operationalStatus: OperationalStatus;
  statusLockedUntil: string | null;
  statusReason: string | null;
  supportsDineIn: boolean;
  supportsTakeaway: boolean;
  supportsPlatformDelivery: boolean;
  homePickupPrivacyMode: HomePickupPrivacyMode;
  dropPointConfig: DropPointConfig | null;
  catalogSelectionMode: CatalogSelectionMode;
  scheduleConfig?: Record<string, unknown>;
  approvedTakeawayUserIds: TakeawayWhitelistEntry[];
  isDeactivated: boolean;
}

export interface BranchSettingsPatch {
  readonly county?: string | null;
  readonly servesOnline?: boolean;
  readonly supportsDineIn?: boolean;
  readonly supportsTakeaway?: boolean;
  readonly supportsPlatformDelivery?: boolean;
  readonly homePickupPrivacyMode?: HomePickupPrivacyMode;
  readonly dropPointConfig?: DropPointConfig | null;
  readonly catalogSelectionMode?: CatalogSelectionMode;
  readonly scheduleConfig?: Record<string, unknown>;
  readonly contactPersonName?: string;
  readonly contactPersonPhone?: string;
  readonly contactPersonEmail?: string | null;
}

function createEmptyBranchState(): BranchAggregateState {
  return {
    id: '',
    brandId: '',
    name: '',
    branchKey: '',
    city: '',
    cityKey: '',
    county: null,
    servesOnline: true,
    brandType: 'SINGLE_BRANCH',
    postcodeSector: '',
    streetAddress: '',
    areaLocality: null,
    latitude: null,
    longitude: null,
    contactPersonName: '',
    contactPersonPhone: '',
    contactPersonEmail: null,
    operationalStatus: 'OPEN',
    statusLockedUntil: null,
    statusReason: null,
    supportsDineIn: true,
    supportsTakeaway: true,
    supportsPlatformDelivery: true,
    homePickupPrivacyMode: 'ORDER_ACCEPTANCE',
    dropPointConfig: null,
    // OPT_OUT_DEFAULT: branch inherits all brand-wide items unless explicitly opted out
    catalogSelectionMode: 'OPT_OUT_DEFAULT',
    approvedTakeawayUserIds: [],
    isDeactivated: false,
  };
}

// Event-sourced Aggregate Root governing branch creation, 1-hour cooldowns, relocation, deactivation, and settings
export class BranchAggregate extends AggregateRoot<BranchAggregateState> {
  private constructor(id: string, state: BranchAggregateState = createEmptyBranchState()) {
    super(id, 'BranchAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): BranchAggregate {
    return new BranchAggregate(id);
  }

  // Domain factory: validates branch attributes, computes defaults, and raises BranchCreated
  public static create(
    branchId: string,
    params: {
      readonly brandId: string;
      readonly brandName: string;
      readonly brandType: BrandType;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly name: string;
      readonly branchKey?: string;
      readonly city: string;
      readonly county?: string;
      readonly servesOnline?: boolean;
      readonly postcodeSector: string;
      readonly streetAddress: string;
      readonly areaLocality?: string;
      readonly latitude?: number;
      readonly longitude?: number;
      readonly contactPersonName: string;
      readonly contactPersonPhone: string;
      readonly contactPersonEmail?: string;
      readonly supportsDineIn?: boolean;
      readonly supportsTakeaway?: boolean;
      readonly supportsPlatformDelivery?: boolean;
      readonly catalogSelectionMode?: CatalogSelectionMode;
    },
    metadata: EventMetadata,
  ): Result<BranchAggregate> {
    const cleanName = params.name.trim();
    if (cleanName.length < 2) {
      return err(
        new DomainError('INVALID_BRANCH_NAME', 'Branch name must be at least 2 characters.', 400),
      );
    }

    const plan = resolveBrandOnboardingPolicy({
      brandType: params.brandType,
    });
    const cityKey = slugifyKey(params.city);
    const branchKey = slugifyKey(params.branchKey ?? cleanName);
    const postcodeSector = params.postcodeSector.trim().toUpperCase();
    const catalogSelectionMode = params.catalogSelectionMode ?? 'OPT_OUT_DEFAULT';
    const supportsDineIn =
      params.brandType === 'HOME_KITCHEN' || params.brandType === 'CLOUD_KITCHEN'
        ? false
        : (params.supportsDineIn ?? plan.fulfillmentDefaults.supportsDineIn);
    const supportsTakeaway = params.supportsTakeaway ?? plan.fulfillmentDefaults.supportsTakeaway;
    const supportsPlatformDelivery =
      params.supportsPlatformDelivery ?? plan.fulfillmentDefaults.supportsPlatformDelivery;

    const initialState = createEmptyBranchState();
    initialState.id = branchId;
    initialState.brandId = params.brandId;

    const agg = new BranchAggregate(branchId, initialState);
    agg.raiseEvent<BranchCreatedPayload>(
      'BranchCreated',
      {
        brandId: params.brandId,
        brandName: params.brandName,
        brandType: params.brandType,
        countryCode: params.countryCode,
        currencyCode: params.currencyCode,
        branchId,
        branchName: cleanName,
        branchKey,
        city: params.city.trim(),
        cityKey,
        county: params.county?.trim() || null,
        servesOnline: params.servesOnline ?? (supportsTakeaway || supportsPlatformDelivery),
        postcodeSector,
        streetAddress: params.streetAddress.trim(),
        areaLocality: params.areaLocality?.trim() ?? null,
        latitude: params.latitude !== undefined ? params.latitude.toFixed(6) : null,
        longitude: params.longitude !== undefined ? params.longitude.toFixed(6) : null,
        contactPersonName: params.contactPersonName.trim(),
        contactPersonPhone: params.contactPersonPhone.trim(),
        contactPersonEmail: params.contactPersonEmail?.trim() ?? null,
        supportsDineIn,
        supportsTakeaway,
        supportsPlatformDelivery,
        catalogSelectionMode,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );

    return ok(agg);
  }

  // Enforces 1-hour BUSY_PAUSED cooldown for non-platform-admin actors and raises BranchStatusUpdated
  public updateOperationalStatus(
    params: {
      readonly operationalStatus: OperationalStatus;
      readonly reason?: string;
      readonly bypassCooldown: boolean;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isDeactivated) {
      return err(
        new DomainError('BRANCH_DEACTIVATED', 'Deactivated branch cannot change status.', 409),
      );
    }
    const now = params.now ?? new Date();
    if (
      !params.bypassCooldown &&
      this.state.operationalStatus === 'BUSY_PAUSED' &&
      this.state.statusLockedUntil &&
      new Date(this.state.statusLockedUntil) > now
    ) {
      return err(
        new DomainError(
          'STATUS_COOLDOWN_ACTIVE',
          `Branch status is locked in BUSY_PAUSED until ${new Date(this.state.statusLockedUntil).toISOString()}.`,
          409,
        ),
      );
    }

    const lockedUntil =
      params.operationalStatus === 'BUSY_PAUSED'
        ? new Date(now.getTime() + 60 * 60 * 1000).toISOString()
        : null;

    this.raiseEvent<BranchStatusUpdatedPayload>(
      'BranchStatusUpdated',
      {
        brandId: this.state.brandId,
        branchId: this.id,
        operationalStatus: params.operationalStatus,
        statusLockedUntil: lockedUntil,
        statusReason: params.reason?.trim() ?? null,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );

    return ok(undefined);
  }

  // Updates branch fulfillment, schedule, privacy, or menu selection settings
  public updateSettings(patch: BranchSettingsPatch, metadata: EventMetadata): Result<void> {
    if (this.state.isDeactivated) {
      return err(
        new DomainError('BRANCH_DEACTIVATED', 'Deactivated branch cannot change settings.', 409),
      );
    }
    this.raiseEvent<BranchSettingsUpdatedPayload>(
      'BranchSettingsUpdated',
      {
        brandId: this.state.brandId,
        branchId: this.id,
        county: patch.county !== undefined ? (patch.county?.trim() ?? null) : undefined,
        servesOnline: patch.servesOnline,
        supportsDineIn: patch.supportsDineIn,
        supportsTakeaway: patch.supportsTakeaway,
        supportsPlatformDelivery: patch.supportsPlatformDelivery,
        homePickupPrivacyMode: patch.homePickupPrivacyMode,
        dropPointConfig: patch.dropPointConfig,
        catalogSelectionMode: patch.catalogSelectionMode,
        scheduleConfig: patch.scheduleConfig,
        contactPersonName: patch.contactPersonName,
        contactPersonPhone: patch.contactPersonPhone,
        contactPersonEmail: patch.contactPersonEmail,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Relocates physical branch address, postcode sector, city, and coordinates
  public relocate(
    params: {
      readonly city: string;
      readonly county?: string | null;
      readonly postcodeSector: string;
      readonly streetAddress: string;
      readonly areaLocality?: string | null;
      readonly latitude?: number;
      readonly longitude?: number;
      readonly auditReason: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isDeactivated) {
      return err(
        new DomainError('BRANCH_DEACTIVATED', 'Deactivated branch cannot be relocated.', 409),
      );
    }
    const cleanReason = params.auditReason.trim();
    if (cleanReason.length < 3) {
      return err(
        new DomainError('AUDIT_REASON_REQUIRED', 'Audit reason (min 3 chars) is required.', 400),
      );
    }

    this.raiseEvent<BranchRelocatedPayload>(
      'BranchRelocated',
      {
        brandId: this.state.brandId,
        branchId: this.id,
        city: params.city.trim(),
        cityKey: slugifyKey(params.city),
        county: params.county !== undefined ? (params.county?.trim() ?? null) : this.state.county,
        postcodeSector: params.postcodeSector.trim().toUpperCase(),
        streetAddress: params.streetAddress.trim(),
        areaLocality:
          params.areaLocality !== undefined
            ? (params.areaLocality?.trim() ?? null)
            : this.state.areaLocality,
        latitude: params.latitude !== undefined ? params.latitude.toFixed(6) : this.state.latitude,
        longitude:
          params.longitude !== undefined ? params.longitude.toFixed(6) : this.state.longitude,
        auditReason: cleanReason,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Permanently deactivates/closes a branch when no unsettled active orders remain
  public deactivate(
    params: {
      readonly hasUnsettledOrders: boolean;
      readonly auditReason: string;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isDeactivated) {
      return ok(undefined);
    }
    if (params.hasUnsettledOrders) {
      return err(
        new DomainError(
          'BRANCH_HAS_ACTIVE_ORDERS',
          'Cannot deactivate branch while open or unsettled orders remain.',
          409,
        ),
      );
    }
    const cleanReason = params.auditReason.trim();
    if (cleanReason.length < 3) {
      return err(
        new DomainError('AUDIT_REASON_REQUIRED', 'Audit reason (min 3 chars) is required.', 400),
      );
    }

    this.raiseEvent<BranchDeactivatedPayload>(
      'BranchDeactivated',
      {
        brandId: this.state.brandId,
        branchId: this.id,
        deactivatedAt: (params.now ?? new Date()).toISOString(),
        auditReason: cleanReason,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Approves or rejects a customer on the branch home-kitchen takeaway whitelist
  public reviewTakeawayWhitelist(
    customerUserId: string,
    decision: 'APPROVED' | 'REJECTED',
    metadata: EventMetadata,
  ): Result<void> {
    this.raiseEvent<TakeawayWhitelistReviewedPayload>(
      'TakeawayWhitelistReviewed',
      {
        brandId: this.state.brandId,
        branchId: this.id,
        customerUserId,
        decision,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Captures a memento snapshot every 5 aggregate versions
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  private applyCreated(p: BranchCreatedPayload): void {
    this.state.id = p.branchId;
    this.state.brandId = p.brandId;
    this.state.name = p.branchName;
    this.state.branchKey = p.branchKey;
    this.state.city = p.city;
    this.state.cityKey = p.cityKey;
    this.state.county = p.county;
    this.state.servesOnline = p.servesOnline;
    this.state.brandType = p.brandType;
    this.state.postcodeSector = p.postcodeSector;
    this.state.streetAddress = p.streetAddress;
    this.state.areaLocality = p.areaLocality;
    this.state.latitude = p.latitude;
    this.state.longitude = p.longitude;
    this.state.contactPersonName = p.contactPersonName;
    this.state.contactPersonPhone = p.contactPersonPhone;
    this.state.contactPersonEmail = p.contactPersonEmail;
    this.state.supportsDineIn = p.supportsDineIn;
    this.state.supportsTakeaway = p.supportsTakeaway;
    this.state.supportsPlatformDelivery = p.supportsPlatformDelivery;
    this.state.catalogSelectionMode = p.catalogSelectionMode;
  }

  private applySettingsPatch(p: BranchSettingsUpdatedPayload): void {
    if (p.county !== undefined) this.state.county = p.county;
    if (p.servesOnline !== undefined) this.state.servesOnline = p.servesOnline;
    if (p.supportsDineIn !== undefined) this.state.supportsDineIn = p.supportsDineIn;
    if (p.supportsTakeaway !== undefined) this.state.supportsTakeaway = p.supportsTakeaway;
    if (p.supportsPlatformDelivery !== undefined) {
      this.state.supportsPlatformDelivery = p.supportsPlatformDelivery;
    }
    if (p.homePickupPrivacyMode !== undefined) {
      this.state.homePickupPrivacyMode = p.homePickupPrivacyMode;
    }
    if (p.dropPointConfig !== undefined) this.state.dropPointConfig = p.dropPointConfig;
    if (p.catalogSelectionMode !== undefined)
      this.state.catalogSelectionMode = p.catalogSelectionMode;
    if (p.scheduleConfig !== undefined) this.state.scheduleConfig = p.scheduleConfig;
    if (p.contactPersonName !== undefined) this.state.contactPersonName = p.contactPersonName;
    if (p.contactPersonPhone !== undefined) this.state.contactPersonPhone = p.contactPersonPhone;
    if (p.contactPersonEmail !== undefined) this.state.contactPersonEmail = p.contactPersonEmail;
  }

  // Deterministic event-sourcing state reducer
  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'BranchCreated': {
        this.applyCreated(event.payload as BranchCreatedPayload);
        break;
      }
      case 'BranchStatusUpdated': {
        const p = event.payload as BranchStatusUpdatedPayload;
        this.state.operationalStatus = p.operationalStatus;
        this.state.statusLockedUntil = p.statusLockedUntil;
        this.state.statusReason = p.statusReason;
        break;
      }
      case 'BranchSettingsUpdated': {
        this.applySettingsPatch(event.payload as BranchSettingsUpdatedPayload);
        break;
      }
      case 'BranchRelocated': {
        const p = event.payload as BranchRelocatedPayload;
        this.state.city = p.city;
        this.state.cityKey = p.cityKey;
        this.state.county = p.county;
        this.state.postcodeSector = p.postcodeSector;
        this.state.streetAddress = p.streetAddress;
        this.state.areaLocality = p.areaLocality;
        this.state.latitude = p.latitude;
        this.state.longitude = p.longitude;
        break;
      }
      case 'BranchDeactivated': {
        this.state.isDeactivated = true;
        this.state.operationalStatus = 'CLOSED';
        break;
      }
      case 'TakeawayWhitelistReviewed': {
        const p = event.payload as TakeawayWhitelistReviewedPayload;
        const filtered = this.state.approvedTakeawayUserIds.filter(
          (e) => e.userId !== p.customerUserId,
        );
        filtered.push({
          userId: p.customerUserId,
          status: p.decision,
        });
        this.state.approvedTakeawayUserIds = filtered;
        break;
      }
    }
  }

  public get snapshot(): Readonly<BranchAggregateState> {
    return this.state;
  }
}
