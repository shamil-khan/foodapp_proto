import * as crypto from 'node:crypto';
import type { KitchenType } from '@foodapp/db';
import {
  hashStaffPassword,
  RESERVED_BRAND_HANDLES,
  slugifyKey,
} from '@/brand/application/onboarding/brand-command-helpers';
import type {
  BrandRegisteredPayload,
  BrandStatusUpdatedByAdminPayload,
} from '@/brand/domain/brand-events';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import { resolveTenantBootstrapPlan } from '@/brand/domain/tenant-bootstrap-strategy';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface BrandAggregateState {
  id: string;
  name: string;
  handle: string;
  countryCode: string;
  currencyCode: string;
  logoUrl: string | null;
  description: string | null;
  isActiveOverride: boolean;
  initialBranchId: string;
  ownerStaffId: string;
}

export interface BrandRegistrationOutcome {
  readonly aggregate: BrandAggregate;
  readonly branchId: string;
  readonly branchKey: string;
  readonly cityKey: string;
  readonly ownerStaffId: string;
}

export interface RegisterBrandDomainInput {
  readonly brandName: string;
  readonly handle: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly logoUrl?: string;
  readonly description?: string;
  readonly kitchenType: KitchenType;
  readonly isMultiBranchEnterprise?: boolean;
  readonly branchName: string;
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
  readonly dropPointConfig?: DropPointConfig | null;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly ownerPassword: string;
}

function createEmptyBrandState(): BrandAggregateState {
  return {
    id: '',
    name: '',
    handle: '',
    countryCode: 'GB',
    currencyCode: 'GBP',
    logoUrl: null,
    description: null,
    isActiveOverride: true,
    initialBranchId: '',
    ownerStaffId: '',
  };
}

// Normalizes optional coordinates, fulfillment flags, and address fields for the initial branch
function resolveInitialBranchFields(params: RegisterBrandDomainInput) {
  const plan = resolveTenantBootstrapPlan({
    kitchenType: params.kitchenType,
    isMultiBranchEnterprise: params.isMultiBranchEnterprise,
  });
  const supportsTakeaway = params.supportsTakeaway ?? plan.fulfillmentDefaults.supportsTakeaway;
  const supportsPlatformDelivery =
    params.supportsPlatformDelivery ?? plan.fulfillmentDefaults.supportsPlatformDelivery;

  return {
    branchId: crypto.randomUUID(),
    branchName: params.branchName.trim(),
    branchKey: slugifyKey(params.branchKey ?? params.branchName),
    city: params.city.trim(),
    cityKey: slugifyKey(params.city),
    county: params.county?.trim() || null,
    servesOnline: params.servesOnline ?? (supportsTakeaway || supportsPlatformDelivery),
    postcodeSector: params.postcodeSector.trim().toUpperCase(),
    streetAddress: params.streetAddress.trim(),
    areaLocality: params.areaLocality?.trim() ?? null,
    latitude: params.latitude !== undefined ? params.latitude.toFixed(6) : null,
    longitude: params.longitude !== undefined ? params.longitude.toFixed(6) : null,
    contactPersonName: params.contactPersonName.trim(),
    contactPersonPhone: params.contactPersonPhone.trim(),
    contactPersonEmail: params.contactPersonEmail?.trim() ?? null,
    supportsDineIn: params.supportsDineIn ?? plan.fulfillmentDefaults.supportsDineIn,
    supportsTakeaway,
    supportsPlatformDelivery,
    dropPointConfig: params.dropPointConfig ?? null,
  };
}

// Normalizes registration inputs and resolves kitchen-type fulfillment defaults into BrandRegisteredPayload
function buildBrandRegisteredPayload(
  brandId: string,
  cleanHandle: string,
  params: RegisterBrandDomainInput,
): BrandRegisteredPayload {
  const branch = resolveInitialBranchFields(params);

  return {
    brandId,
    brandName: params.brandName.trim(),
    brandHandle: cleanHandle,
    countryCode: params.countryCode.trim().toUpperCase(),
    currencyCode: params.currencyCode.trim().toUpperCase(),
    logoUrl: params.logoUrl ?? null,
    description: params.description ?? null,
    layoutTemplateId:
      params.kitchenType === 'HOME_KITCHEN' ? 'home_creator_warm_v1' : 'pos_modern_v1',
    branchId: branch.branchId,
    branchName: branch.branchName,
    branchKey: branch.branchKey,
    city: branch.city,
    cityKey: branch.cityKey,
    county: branch.county,
    servesOnline: branch.servesOnline,
    postcodeSector: branch.postcodeSector,
    streetAddress: branch.streetAddress,
    areaLocality: branch.areaLocality,
    latitude: branch.latitude,
    longitude: branch.longitude,
    contactPersonName: branch.contactPersonName,
    contactPersonPhone: branch.contactPersonPhone,
    contactPersonEmail: branch.contactPersonEmail,
    supportsDineIn: branch.supportsDineIn,
    supportsTakeaway: branch.supportsTakeaway,
    supportsPlatformDelivery: branch.supportsPlatformDelivery,
    dropPointConfig: branch.dropPointConfig,
    kitchenType: params.kitchenType,
    isMultiBranchEnterprise: Boolean(params.isMultiBranchEnterprise),
    ownerStaffId: crypto.randomUUID(),
    ownerName: params.ownerName.trim(),
    ownerEmail: params.ownerEmail.trim().toLowerCase(),
    ownerPhone: params.ownerPhone?.trim() || undefined,
    ownerPasswordHash: hashStaffPassword(params.ownerPassword),
  };
}

// Event-sourced Aggregate Root governing Brand tenant registration and admin status toggles
export class BrandAggregate extends AggregateRoot<BrandAggregateState> {
  private constructor(id: string, state: BrandAggregateState = createEmptyBrandState()) {
    super(id, 'BrandAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): BrandAggregate {
    return new BrandAggregate(id);
  }

  // Domain factory: validates handle, resolves bootstrap plan, and raises BrandRegistered
  public static register(
    brandId: string,
    params: RegisterBrandDomainInput,
    metadata: EventMetadata,
  ): Result<BrandRegistrationOutcome> {
    const cleanHandle = slugifyKey(params.handle);
    if (RESERVED_BRAND_HANDLES.has(cleanHandle)) {
      return err(
        new DomainError(
          'RESERVED_HANDLE',
          `Brand handle "${cleanHandle}" is reserved by the platform.`,
          400,
        ),
      );
    }

    const payload = buildBrandRegisteredPayload(brandId, cleanHandle, params);
    const initialState = createEmptyBrandState();
    initialState.id = brandId;

    const agg = new BrandAggregate(brandId, initialState);
    agg.raiseEvent<BrandRegisteredPayload>('BrandRegistered', payload, {
      requestId: metadata.requestId,
      actorId: metadata.actorId,
      brandId,
    });

    return ok({
      aggregate: agg,
      branchId: payload.branchId,
      branchKey: payload.branchKey,
      cityKey: payload.cityKey,
      ownerStaffId: payload.ownerStaffId,
    });
  }

  // Platform admin activation/suspension transition
  public setAdminActiveStatus(isActive: boolean, metadata: EventMetadata): Result<void> {
    this.raiseEvent<BrandStatusUpdatedByAdminPayload>(
      'BrandStatusUpdatedByAdmin',
      {
        brandId: this.id,
        isActive,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.id,
      },
    );
    return ok(undefined);
  }

  // Captures a memento snapshot every 5 aggregate versions
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  // Deterministic event-sourcing state reducer
  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'BrandRegistered') {
      const p = event.payload as BrandRegisteredPayload;
      this.state.id = p.brandId;
      this.state.name = p.brandName;
      this.state.handle = p.brandHandle;
      this.state.countryCode = p.countryCode;
      this.state.currencyCode = p.currencyCode;
      this.state.logoUrl = p.logoUrl;
      this.state.description = p.description;
      this.state.isActiveOverride = true;
      this.state.initialBranchId = p.branchId;
      this.state.ownerStaffId = p.ownerStaffId;
    } else if (event.eventType === 'BrandStatusUpdatedByAdmin') {
      const p = event.payload as BrandStatusUpdatedByAdminPayload;
      this.state.isActiveOverride = p.isActive;
    }
  }

  public get snapshot(): Readonly<BrandAggregateState> {
    return this.state;
  }
}
