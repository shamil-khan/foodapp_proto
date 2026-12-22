import type { PermissionEffect, TenantPermission, TerminalMode } from '@foodapp/db';
import type { DomainEvent } from '@/core/domain/domain-event';

export interface StaffRoleCreatedPayload {
  readonly roleId: string;
  readonly brandId: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly TenantPermission[];
}

export interface StaffRoleUpdatedPayload {
  readonly roleId: string;
  readonly brandId: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly TenantPermission[];
}

export interface StaffRoleDeletedPayload {
  readonly roleId: string;
  readonly brandId: string;
}

export interface NormalizedDirectPermissionRule {
  readonly permission: TenantPermission;
  readonly effect: PermissionEffect;
  readonly reason: string | null;
  readonly validFrom: string | null;
  readonly expiresAt: string | null;
}

export interface PosStaffProvisionedPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly name: string;
  readonly username: string;
  readonly passwordHash: string;
  readonly staffCode: string | null;
  readonly pinHash: string | null;
  readonly branchId: string;
  readonly roleId: string;
}

export interface StaffBranchAccessAssignedPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly roleId: string;
  readonly isPrimary?: boolean;
  readonly directRules: readonly NormalizedDirectPermissionRule[];
}

export interface StaffPinConfiguredPayload {
  readonly staffId: string;
  readonly brandId: string;
  readonly staffCode: string;
  readonly pinHash: string;
}

export interface PosDevicePairedPayload {
  readonly deviceId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly deviceCode: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly tokenHash: string;
  readonly pairedByStaffId: string;
  readonly isRebind: boolean;
}

export interface PosDeviceRevokedPayload {
  readonly deviceId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly revokedByStaffId: string;
  readonly revokedAt: string;
}

export interface DeviceProvisioningRequestedPayload {
  readonly requestId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly requestedByStaffId: string;
  readonly quantity: number;
  readonly terminalMode: TerminalMode;
  readonly hardwareNotes: string | null;
  readonly shippingAddress: string;
}

export interface DeviceProvisioningFulfilledPayload {
  readonly requestId: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly fulfilledByPlatformUserId: string;
  readonly devices: readonly {
    readonly deviceId: string;
    readonly deviceCode: string;
    readonly terminalLabel: string;
    readonly terminalMode: TerminalMode;
    readonly tokenHash: string;
    readonly pairedByStaffId: string;
  }[];
}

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

export interface CustomerAddressDeletedPayload {
  readonly userId: string;
  readonly addressId: string;
}

export interface CustomerSearchSavedPayload {
  readonly userId: string;
  readonly searchType: string;
  readonly queryText: string;
  readonly city: string | null;
  readonly county: string | null;
  readonly postcodeSector: string | null;
  readonly tag: string | null;
}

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

export type StaffBranchAccessAssignedEvent = DomainEvent<StaffBranchAccessAssignedPayload>;

export type StaffPinConfiguredEvent = DomainEvent<StaffPinConfiguredPayload>;

export type PosDevicePairedEvent = DomainEvent<PosDevicePairedPayload>;

export type PosDeviceRevokedEvent = DomainEvent<PosDeviceRevokedPayload>;
