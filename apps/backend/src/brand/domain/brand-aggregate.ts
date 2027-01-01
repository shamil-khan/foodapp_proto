import * as crypto from 'node:crypto';
import type { BrandType } from '@foodapp/db';
import {
  hashStaffPassword,
  RESERVED_BRAND_HANDLES,
  slugifyKey,
} from '@/brand/application/onboarding/brand-command-helpers';
import type {
  BrandRecoveryKeyRotatedPayload,
  BrandRegisteredPayload,
  BrandSettingsUpdatedPayload,
  BrandStatusUpdatedByAdminPayload,
} from '@/brand/domain/brand-events';
import { resolveBrandOnboardingPolicy } from '@/brand/domain/brand-onboarding-policy';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BillingCycle } from '@/core/domain/shared-types';

export interface BrandAggregateState {
  id: string;
  name: string;
  handle: string;
  brandType: BrandType;
  legalEntityName: string | null;
  companyRegistrationNumber: string | null;
  countryCode: string;
  currencyCode: string;
  logoUrl: string | null;
  description: string | null;
  enableCustomerDiscounts: boolean;
  isVatRegistered: boolean;
  vatNumber: string | null;
  billingEmail: string;
  referralPartnerCode: string | null;
  selectedGatewayCode: string;
  payoutAccountId: string | null;
  isActiveOverride: boolean;
  isPayoutHeld: boolean;
  recoveryPublicKey: string;
  recoveryKeyVersion: number;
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
  readonly brandType: BrandType;
  readonly legalEntityName?: string | null;
  readonly companyRegistrationNumber?: string | null;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly logoUrl?: string;
  readonly description?: string;
  readonly enableCustomerDiscounts?: boolean;
  readonly isVatRegistered?: boolean;
  readonly vatNumber?: string | null;
  readonly billingEmail?: string;
  readonly referralPartnerCode?: string | null;
  readonly selectedGatewayCode: string;
  readonly payoutAccountId?: string | null;
  readonly planId: string;
  readonly billingCycle: BillingCycle;
  readonly addonModuleKeys?: readonly string[];
  readonly paymentMethodToken?: string | null;
  readonly agreementId: string;
  readonly termsAcceptedVersion: string;
  readonly acceptedIp: string;
  readonly acceptedUserAgent?: string | null;
  readonly recoveryPublicKey: string;
  readonly recoveryPrivateKeyEncrypted: string;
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
    brandType: 'SINGLE_BRANCH',
    legalEntityName: null,
    companyRegistrationNumber: null,
    countryCode: 'GB',
    currencyCode: 'GBP',
    logoUrl: null,
    description: null,
    enableCustomerDiscounts: false,
    isVatRegistered: false,
    vatNumber: null,
    billingEmail: '',
    referralPartnerCode: null,
    selectedGatewayCode: 'STRIPE',
    payoutAccountId: null,
    isActiveOverride: true,
    isPayoutHeld: false,
    recoveryPublicKey: '',
    recoveryKeyVersion: 1,
    initialBranchId: '',
    ownerStaffId: '',
  };
}

// Normalizes optional coordinates, fulfillment flags, and address fields for the initial branch
function resolveInitialBranchFields(params: RegisterBrandDomainInput) {
  const plan = resolveBrandOnboardingPolicy({
    brandType: params.brandType,
  });
  const supportsDineIn =
    params.brandType === 'HOME_KITCHEN' || params.brandType === 'CLOUD_KITCHEN'
      ? false
      : (params.supportsDineIn ?? plan.fulfillmentDefaults.supportsDineIn);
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
    supportsDineIn,
    supportsTakeaway,
    supportsPlatformDelivery,
    dropPointConfig: params.dropPointConfig ?? null,
  };
}

// Normalizes registration inputs and resolves BrandType fulfillment defaults into BrandRegisteredPayload
function buildBrandRegisteredPayload(
  brandId: string,
  cleanHandle: string,
  params: RegisterBrandDomainInput,
  now: Date,
): BrandRegisteredPayload {
  const branch = resolveInitialBranchFields(params);
  const cleanOwnerEmail = params.ownerEmail.trim().toLowerCase();

  return {
    brandId,
    brandName: params.brandName.trim(),
    brandHandle: cleanHandle,
    brandType: params.brandType,
    legalEntityName: params.legalEntityName?.trim() || null,
    companyRegistrationNumber: params.companyRegistrationNumber?.trim() || null,
    countryCode: params.countryCode.trim().toUpperCase(),
    currencyCode: params.currencyCode.trim().toUpperCase(),
    logoUrl: params.logoUrl ?? null,
    description: params.description ?? null,
    layoutTemplateId:
      params.brandType === 'HOME_KITCHEN' ? 'home_creator_warm_v1' : 'pos_modern_v1',
    enableCustomerDiscounts: Boolean(params.enableCustomerDiscounts),
    isVatRegistered: Boolean(params.isVatRegistered),
    vatNumber: params.isVatRegistered ? params.vatNumber?.trim() || null : null,
    billingEmail: (params.billingEmail?.trim() || cleanOwnerEmail).toLowerCase(),
    referralPartnerCode: params.referralPartnerCode?.trim().toUpperCase() || null,
    selectedGatewayCode: params.selectedGatewayCode.trim().toUpperCase(),
    payoutAccountId: params.payoutAccountId?.trim() || null,
    planId: params.planId,
    billingCycle: params.billingCycle,
    addonModuleKeys: Array.from(params.addonModuleKeys ?? []),
    paymentMethodToken: params.paymentMethodToken?.trim() || null,
    agreementId: params.agreementId,
    termsAcceptedVersion: params.termsAcceptedVersion.trim(),
    termsAcceptedAt: now.toISOString(),
    acceptedIp: params.acceptedIp.trim() || '127.0.0.1',
    acceptedUserAgent: params.acceptedUserAgent?.trim().slice(0, 250) || null,
    recoveryPublicKey: params.recoveryPublicKey,
    recoveryPrivateKeyEncrypted: params.recoveryPrivateKeyEncrypted,
    recoveryKeyVersion: 1,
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
    ownerStaffId: crypto.randomUUID(),
    ownerName: params.ownerName.trim(),
    ownerEmail: cleanOwnerEmail,
    ownerPhone: params.ownerPhone?.trim() || undefined,
    ownerPasswordHash: hashStaffPassword(params.ownerPassword),
  };
}

// Event-sourced Aggregate Root governing Brand registration, recovery key rotation, and admin status
export class BrandAggregate extends AggregateRoot<BrandAggregateState> {
  private constructor(id: string, state: BrandAggregateState = createEmptyBrandState()) {
    super(id, 'BrandAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): BrandAggregate {
    return new BrandAggregate(id);
  }

  public static fromSnapshot(id: string, state: BrandAggregateState): BrandAggregate {
    return new BrandAggregate(id, structuredClone(state));
  }

  // Domain factory: validates handle, legal agreement acceptance, and raises BrandRegistered
  public static register(
    brandId: string,
    params: RegisterBrandDomainInput,
    metadata: EventMetadata,
    now: Date = new Date(),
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

    if (!params.termsAcceptedVersion.trim()) {
      return err(
        new DomainError(
          'AGREEMENT_REQUIRED',
          'Regional legal agreement acceptance is required.',
          400,
        ),
      );
    }

    const payload = buildBrandRegisteredPayload(brandId, cleanHandle, params, now);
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

  // Updates brand-level settings such as customer floor discount opt-in toggle
  public updateSettings(
    params: {
      readonly enableCustomerDiscounts?: boolean;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const nextDiscounts =
      params.enableCustomerDiscounts !== undefined
        ? params.enableCustomerDiscounts
        : this.state.enableCustomerDiscounts;
    this.raiseEvent<BrandSettingsUpdatedPayload>(
      'BrandSettingsUpdated',
      {
        brandId: this.id,
        enableCustomerDiscounts: nextDiscounts,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.id,
      },
    );
    return ok(undefined);
  }

  // 1-click rotation of the brand's silent asymmetric recovery keypair
  public rotateRecoveryKey(
    params: {
      readonly recoveryPublicKey: string;
      readonly recoveryPrivateKeyEncrypted: string;
      readonly auditReason: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const cleanReason = params.auditReason.trim();
    if (cleanReason.length < 3) {
      return err(
        new DomainError('AUDIT_REASON_REQUIRED', 'Audit reason (min 3 chars) is required.', 400),
      );
    }
    this.raiseEvent<BrandRecoveryKeyRotatedPayload>(
      'BrandRecoveryKeyRotated',
      {
        brandId: this.id,
        recoveryPublicKey: params.recoveryPublicKey,
        recoveryPrivateKeyEncrypted: params.recoveryPrivateKeyEncrypted,
        recoveryKeyVersion: this.state.recoveryKeyVersion + 1,
        auditReason: cleanReason,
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
      this.state.brandType = p.brandType;
      this.state.legalEntityName = p.legalEntityName;
      this.state.companyRegistrationNumber = p.companyRegistrationNumber;
      this.state.countryCode = p.countryCode;
      this.state.currencyCode = p.currencyCode;
      this.state.logoUrl = p.logoUrl;
      this.state.description = p.description;
      this.state.enableCustomerDiscounts = p.enableCustomerDiscounts;
      this.state.isVatRegistered = p.isVatRegistered;
      this.state.vatNumber = p.vatNumber;
      this.state.billingEmail = p.billingEmail;
      this.state.referralPartnerCode = p.referralPartnerCode;
      this.state.selectedGatewayCode = p.selectedGatewayCode;
      this.state.payoutAccountId = p.payoutAccountId;
      this.state.isActiveOverride = true;
      this.state.recoveryPublicKey = p.recoveryPublicKey;
      this.state.recoveryKeyVersion = p.recoveryKeyVersion;
      this.state.initialBranchId = p.branchId;
      this.state.ownerStaffId = p.ownerStaffId;
    } else if (event.eventType === 'BrandStatusUpdatedByAdmin') {
      const p = event.payload as BrandStatusUpdatedByAdminPayload;
      this.state.isActiveOverride = p.isActive;
    } else if (event.eventType === 'BrandSettingsUpdated') {
      const p = event.payload as BrandSettingsUpdatedPayload;
      this.state.enableCustomerDiscounts = p.enableCustomerDiscounts;
    } else if (event.eventType === 'BrandRecoveryKeyRotated') {
      const p = event.payload as BrandRecoveryKeyRotatedPayload;
      this.state.recoveryPublicKey = p.recoveryPublicKey;
      this.state.recoveryKeyVersion = p.recoveryKeyVersion;
    }
  }

  public get snapshot(): Readonly<BrandAggregateState> {
    return this.state;
  }
}
