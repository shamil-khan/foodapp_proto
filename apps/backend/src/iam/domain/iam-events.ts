import type { DomainEvent } from '@/core/domain/domain-event';
import type { BrandPermission, PermissionEffect, TerminalMode } from '@/core/domain/shared-types';

export interface StaffIdProofEntry {
  readonly name: string | null;
  readonly value: string | null;
}

export interface StaffIdProofInput {
  readonly name?: string | null;
  readonly value?: string | null;
}

export interface StaffProfileFieldsPayload {
  readonly preferredName: string | null;
  readonly secondaryPhone: string | null;
  readonly whatsappNumber: string | null;
  readonly primaryAddress: string | null;
  readonly secondaryAddress: string | null;
  readonly avatarUrl: string | null;
  readonly idProofs: readonly StaffIdProofEntry[];
}

export interface NormalizedDirectPermissionRule {
  readonly permission: BrandPermission;
  readonly effect: PermissionEffect;
  readonly reason: string | null;
  readonly validFrom: string | null;
  readonly expiresAt: string | null;
}

// Raised when a staff role is created with its initial permission set
export interface StaffRoleCreatedPayload {
  readonly roleId: string;
  readonly brandId: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly BrandPermission[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string | null;
}

// Raised when an existing custom staff role's metadata or permissions are updated
export interface StaffRoleUpdatedPayload {
  readonly roleId: string;
  readonly brandId: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly BrandPermission[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string | null;
}

// Raised when an unused custom staff role is soft-deleted
export interface StaffRoleDeletedPayload {
  readonly roleId: string;
  readonly brandId: string;
}

// Raised when a staff member is assigned a branch role and optional direct ALLOW/DENY rules
export interface StaffBranchAccessAssignedPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly roleId: string;
  readonly isPrimary?: boolean;
  readonly directRules: readonly NormalizedDirectPermissionRule[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string | null;
}

// Raised when an authorized brand owner/manager or platform admin suspends a staff account
export interface StaffSuspendedPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly suspendedByActorId: string;
  readonly suspensionReason: string;
  readonly suspendedAt: string;
}

// Raised when a previously suspended staff account is restored to active status
export interface StaffReinstatedPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly reinstatedByActorId: string;
  readonly auditReason: string | null;
  readonly reinstatedAt: string;
}

// Raised when a new brand staff member is provisioned with profile, ID proofs, and optional keypad PIN
export interface PosStaffProvisionedPayload extends StaffProfileFieldsPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly fullName: string;
  readonly username: string;
  readonly email: string | null;
  readonly primaryPhone: string | null;
  readonly passwordHash: string;
  readonly staffCode: string | null;
  readonly pinHash: string | null;
  readonly branchId: string;
  readonly roleId: string;
  readonly designation: string | null;
}

// Raised when a staff member's profile contact fields, avatar, or regional ID proofs are updated
export interface PosStaffProfileUpdatedPayload extends StaffProfileFieldsPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly fullName: string;
  readonly email: string | null;
  readonly primaryPhone: string | null;
  readonly designation: string | null;
}

// Raised when a staff member's numeric staff code and/or 6-digit keypad PIN is configured or reset
export interface StaffPinConfiguredPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly staffCode: string;
  readonly pinHash: string;
}

// Raised when a POS terminal hardware device is paired or re-bound to a branch
export interface PosTerminalPairedPayload {
  readonly deviceId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly deviceCode: string;
  readonly stationNumber: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly tokenHash: string;
  readonly pairedByStaffId: string;
  readonly isRebind: boolean;
  readonly hardwareId: string;
  readonly hardwarePlatform: string;
  readonly deviceModel: string | null;
  readonly pairedIpAddress: string | null;
  readonly assetTag: string | null;
}

// Raised when a paired POS terminal is revoked by management
export interface PosTerminalRevokedPayload {
  readonly deviceId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly revokedByStaffId: string;
  readonly revokedAt: string;
}

// Raised when a paired POS terminal is unpaired and soft-deleted
export interface PosTerminalUnpairedPayload {
  readonly deviceId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly unpairedByStaffId: string;
  readonly unpairedAt: string;
}

// Raised when a branch requests hardware terminal provisioning
export interface TerminalRequestSubmittedPayload {
  readonly requestId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly requestedByStaffId: string;
  readonly quantity: number;
  readonly terminalMode: TerminalMode;
  readonly hardwareNotes: string | null;
  readonly shippingAddress: string;
}

// Raised when a platform admin fulfills a terminal provisioning request
export interface TerminalRequestFulfilledPayload {
  readonly requestId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly fulfilledByPlatformUserId: string;
  readonly devices: readonly {
    readonly deviceId: string;
    readonly deviceCode: string;
    readonly stationNumber: string;
    readonly terminalLabel: string;
    readonly terminalMode: TerminalMode;
    readonly tokenHash: string;
    readonly pairedByStaffId: string;
    readonly hardwareId: string;
    readonly hardwarePlatform: string;
  }[];
}

// Raised when a customer saves a delivery address
export interface CustomerAddressSavedPayload {
  readonly userId: string;
  readonly addressId: string;
  readonly label: string;
  readonly recipientName: string;
  readonly city: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly isDefault: boolean;
}

// Raised when a customer deletes a saved delivery address
export interface CustomerAddressDeletedPayload {
  readonly userId: string;
  readonly addressId: string;
}

// Raised when a customer saves a recent search
export interface CustomerSearchSavedPayload {
  readonly userId: string;
  readonly searchType: string;
  readonly queryText: string;
  readonly city: string | null;
  readonly county: string | null;
  readonly postcodeSector: string | null;
  readonly tag: string | null;
}

// Raised when a customer toggles a favorite brand, branch, or dish
export interface CustomerFavoriteToggledPayload {
  readonly userId: string;
  readonly targetType: 'BRAND' | 'BRANCH' | 'DISH';
  readonly targetId: string;
  readonly titleSnapshot: string;
  readonly subtitleSnapshot: string | null;
  readonly imageUrlSnapshot: string | null;
  readonly brandHandle: string | null;
  readonly branchId: string | null;
  readonly cityKey: string | null;
  readonly branchKey: string | null;
  readonly removeIfExists: boolean;
}

export type StaffRoleCreatedEvent = DomainEvent<StaffRoleCreatedPayload>;

export type StaffRoleUpdatedEvent = DomainEvent<StaffRoleUpdatedPayload>;

export type StaffRoleDeletedEvent = DomainEvent<StaffRoleDeletedPayload>;

export type PosStaffProvisionedEvent = DomainEvent<PosStaffProvisionedPayload>;

export type PosStaffProfileUpdatedEvent = DomainEvent<PosStaffProfileUpdatedPayload>;

export type StaffBranchAccessAssignedEvent = DomainEvent<StaffBranchAccessAssignedPayload>;

export type StaffSuspendedEvent = DomainEvent<StaffSuspendedPayload>;

export interface StaffOffboardedPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly offboardedByActorId: string;
  readonly offboardedAt: string;
}

export type StaffReinstatedEvent = DomainEvent<StaffReinstatedPayload>;

export type StaffOffboardedEvent = DomainEvent<StaffOffboardedPayload>;

export type StaffPinConfiguredEvent = DomainEvent<StaffPinConfiguredPayload>;

export type PosTerminalPairedEvent = DomainEvent<PosTerminalPairedPayload>;

export type PosTerminalRevokedEvent = DomainEvent<PosTerminalRevokedPayload>;

export type PosTerminalUnpairedEvent = DomainEvent<PosTerminalUnpairedPayload>;

export type TerminalRequestSubmittedEvent = DomainEvent<TerminalRequestSubmittedPayload>;

export type TerminalRequestFulfilledEvent = DomainEvent<TerminalRequestFulfilledPayload>;

export type CustomerAddressSavedEvent = DomainEvent<CustomerAddressSavedPayload>;

export type CustomerAddressDeletedEvent = DomainEvent<CustomerAddressDeletedPayload>;

export type CustomerSearchSavedEvent = DomainEvent<CustomerSearchSavedPayload>;

export type CustomerFavoriteToggledEvent = DomainEvent<CustomerFavoriteToggledPayload>;

export interface PlatformStaffRoleAssignedPayload {
  readonly userId: string;
  readonly platformStaffRoleId: string;
}
