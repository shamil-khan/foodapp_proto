import type { BrandPermission } from '@/core/domain/shared-types';
import type { RiskPolicyLookupEntry } from '@/iam/domain/device-pairing';
import type {
  DeviceProvisioningState,
  PosDeviceAggregateState,
} from '@/iam/domain/pos-device-aggregate';
import type { StaffMemberAggregateState } from '@/iam/domain/staff-member-aggregate';
import type { StaffRoleAggregateState } from '@/iam/domain/staff-role-aggregate';

// Outbound read-only contract for cross-aggregate uniqueness checks and v0 baseline rehydration
export interface BrandDirectory {
  isRoleNameTaken(brandId: string, cleanName: string): Promise<boolean>;
  hasActiveRoleAssignments(roleId: string): Promise<boolean>;
  loadStaffRoleBaseline(roleId: string): Promise<StaffRoleAggregateState | undefined>;
  validateBranchAndRoleInBrand(
    brandId: string,
    branchId: string,
    roleId: string,
  ): Promise<{
    readonly branchExists: boolean;
    readonly roleExists: boolean;
    readonly roleName: string | null;
    readonly rolePermissions: readonly BrandPermission[];
  }>;
  isUsernameTaken(brandId: string, cleanUsername: string): Promise<boolean>;
  isStaffCodeTaken(brandId: string, staffCode: string, excludeStaffId?: string): Promise<boolean>;
  findStaffPrimaryRoleName(staffId: string, includeSuspended?: boolean): Promise<string | null>;
  findStaffPasswordHash(staffId: string): Promise<string | null>;
  findBrandOwnerRole(brandId: string): Promise<{
    readonly id: string;
    readonly name: string;
  } | null>;
  loadStaffMemberBaseline(staffId: string): Promise<StaffMemberAggregateState | undefined>;
  findBranchWithBrand(branchId: string): Promise<{
    readonly branchId: string;
    readonly branchName: string;
    readonly brandId: string;
    readonly brandHandle: string;
  } | null>;
  findBrandByHandleForPairing(brandHandle: string): Promise<{
    readonly id: string;
    readonly name: string;
    readonly handle: string;
    readonly isActiveOverride: boolean;
  } | null>;
  findBrandById(brandId: string): Promise<{
    readonly id: string;
    readonly handle: string;
  } | null>;
  listActiveBranchesForPairing(brandId: string): Promise<
    readonly {
      readonly id: string;
      readonly name: string;
      readonly branchKey: string;
      readonly allowedCidrs: string | null;
    }[]
  >;
  findBranchById(branchId: string): Promise<{
    readonly id: string;
    readonly name: string;
  } | null>;
  findStaffForPairing(
    brandId: string,
    rawIdentifier: string,
  ): Promise<{
    readonly id: string;
    readonly name: string;
    readonly email: string | null;
    readonly phoneNumber: string | null;
  } | null>;
  isStaffAssignedToBranch(staffId: string, branchId: string): Promise<boolean>;
  findSamePhysicalDevice(
    brandId: string,
    branchId: string,
    currentDeviceToken?: string | null,
  ): Promise<{
    readonly id: string;
    readonly deviceCode: string;
  } | null>;
  isTerminalLabelTaken(
    brandId: string,
    branchId: string,
    cleanLabel: string,
    excludeDeviceId?: string,
  ): Promise<boolean>;
  loadDeviceBaseline(deviceId: string): Promise<PosDeviceAggregateState | undefined>;
  loadProvisioningRequestBaseline(requestId: string): Promise<DeviceProvisioningState | undefined>;
  findCustomerAddresses(userId: string): Promise<
    readonly {
      readonly id: string;
      readonly postcodeSector: string;
      readonly streetAddress: string;
    }[]
  >;
  customerAddressExists(userId: string, addressId: string): Promise<boolean>;
  listActiveStationNumbers(brandId: string, branchId: string): Promise<string[]>;
  isStationNumberTaken(
    brandId: string,
    branchId: string,
    stationNumber: string,
    excludeDeviceId?: string,
  ): Promise<boolean>;
  findDeviceIdByRawToken(rawDeviceToken?: string | null): Promise<string | null>;
  loadPermissionRiskPolicies(): Promise<ReadonlyMap<string, RiskPolicyLookupEntry>>;
}
