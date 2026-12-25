import type { StaffAssignedBranchDto } from '@/iam/domain/auth-actor';

export interface CustomerUserRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly phoneNumber: string | null;
  readonly role: string;
}

export interface PlatformAdminUserRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: string;
  readonly banned: boolean | null;
}

export interface AuthBrandRecord {
  readonly id: string;
  readonly handle: string;
  readonly isActiveOverride: boolean;
}

export interface AuthStaffRecord {
  readonly id: string;
  readonly brandId: string;
  readonly staffCode: string | null;
  readonly username: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly passwordHash: string;
  readonly pinHash: string | null;
}

// Outbound persistence contract for customer, platform admin, and POS staff authentication
export interface IdentityDirectory {
  findUserByPhone(phoneNumber: string): Promise<CustomerUserRecord | null>;
  createPrototypeCustomer(params: {
    readonly email: string;
    readonly name: string;
    readonly phoneNumber: string;
  }): Promise<string | null>;
  findUserByEmail(email: string): Promise<PlatformAdminUserRecord | null>;
  findCredentialPasswordHash(userId: string): Promise<string | null>;
  findBrandByHandle(brandHandle: string): Promise<AuthBrandRecord | null>;
  findBrandById(brandId: string): Promise<AuthBrandRecord | null>;
  markDeviceSeen(deviceId: string, currentStatus: string, actorId: string): Promise<void>;
  findBrandStaffByIdentifier(brandId: string, identifier: string): Promise<AuthStaffRecord | null>;
  findBrandStaffByCode(brandId: string, staffCode: string): Promise<AuthStaffRecord | null>;
  findBrandStaffById(brandId: string, staffId: string): Promise<AuthStaffRecord | null>;
  findAssignedBranchesForStaff(
    brandId: string,
    staffId: string,
  ): Promise<readonly StaffAssignedBranchDto[]>;
}
