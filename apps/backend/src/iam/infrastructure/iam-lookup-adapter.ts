import {
  BrandBranchTable,
  BrandStaffTable,
  BrandTable,
  CustomerAddressTable,
  DeviceProvisioningRequestTable,
  type PosDeviceStatus,
  PosTerminalDeviceTable,
  StaffBranchAssignmentTable,
  StaffRolePermissionTable,
  StaffRoleTable,
  sqlSelect,
  type TenantPermission,
  type TerminalMode,
} from '@foodapp/db';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { hashDeviceSecretToken } from '@/iam/domain/device-pairing';
import type {
  DeviceProvisioningState,
  PosDeviceAggregateState,
} from '@/iam/domain/pos-device-aggregate';
import type { StaffMemberAggregateState } from '@/iam/domain/staff-member-aggregate';
import {
  type StaffRoleAggregateState,
  sanitizeTenantPermissions,
} from '@/iam/domain/staff-role-aggregate';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

// Pure read-only lookup & v0 baseline adapter for IAM command pre-conditions and seeded aggregate rehydration
export class IamLookupAdapter {
  private readonly readRepo: ReadRepository;
  private readonly permissionCache: RolePermissionCache;

  constructor(readRepo: ReadRepository, permissionCache: RolePermissionCache) {
    this.readRepo = readRepo;
    this.permissionCache = permissionCache;
  }

  // Checks whether a role name already exists within a brand
  async isRoleNameTaken(brandId: string, cleanName: string): Promise<boolean> {
    const rCols = StaffRoleTable.cols;
    return this.readRepo.exists(
      sqlSelect(StaffRoleTable)
        .select([
          rCols.id,
        ])
        .whereEq(rCols.brandId, brandId)
        .whereEq(rCols.name, cleanName)
        .activeOnly()
        .compile(),
    );
  }

  // Checks whether a custom role has active staff branch assignments
  async hasActiveRoleAssignments(roleId: string): Promise<boolean> {
    const aCols = StaffBranchAssignmentTable.cols;
    return this.readRepo.exists(
      sqlSelect(StaffBranchAssignmentTable)
        .select([
          aCols.id,
        ])
        .whereEq(aCols.staffRoleId, roleId)
        .activeOnly()
        .take(1)
        .compile(),
    );
  }

  // Loads v0 baseline state for a SQL-seeded or projected StaffRole row before replaying PgEventStore
  async loadStaffRoleBaseline(roleId: string): Promise<StaffRoleAggregateState | undefined> {
    const rCols = StaffRoleTable.cols;
    const pCols = StaffRolePermissionTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(StaffRoleTable)
        .select([
          rCols.id,
          rCols.brandId,
          rCols.name,
          rCols.description,
          rCols.isSystemRole,
        ])
        .whereEq(rCols.id, roleId)
        .activeOnly()
        .compile(),
    );
    if (!row) return undefined;

    const permRows = await this.readRepo.findMany(
      sqlSelect(StaffRolePermissionTable)
        .select([
          pCols.permission,
        ])
        .whereEq(pCols.staffRoleId, row.id)
        .activeOnly()
        .compile(),
    );

    return {
      id: row.id,
      brandId: row.brandId,
      name: row.name,
      description: row.description,
      isSystemRole: row.isSystemRole,
      permissions: sanitizeTenantPermissions(permRows.map((p) => p.permission)),
      isDeleted: false,
    };
  }

  // Validates branch membership and role existence within a brand for staff assignment
  async validateBranchAndRoleInBrand(
    brandId: string,
    branchId: string,
    roleId: string,
  ): Promise<{
    readonly branchExists: boolean;
    readonly roleExists: boolean;
    readonly rolePermissions: readonly TenantPermission[];
  }> {
    const bCols = BrandBranchTable.cols;
    const branchExists = await this.readRepo.exists(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
        ])
        .whereEq(bCols.id, branchId)
        .whereEq(bCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );

    const rCols = StaffRoleTable.cols;
    const role = await this.readRepo.findOne(
      sqlSelect(StaffRoleTable)
        .select([
          rCols.id,
          rCols.brandId,
        ])
        .whereEq(rCols.id, roleId)
        .activeOnly()
        .compile(),
    );
    const roleExists = role?.brandId === brandId;
    const rolePermissions = roleExists
      ? ((await this.permissionCache.getPermissionsForRole(roleId)) as readonly TenantPermission[])
      : [];

    return {
      branchExists,
      roleExists,
      rolePermissions,
    };
  }

  // Checks whether a staff username is already taken within a brand
  async isUsernameTaken(brandId: string, cleanUsername: string): Promise<boolean> {
    const sCols = BrandStaffTable.cols;
    return this.readRepo.exists(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
        ])
        .whereEq(sCols.brandId, brandId)
        .whereEq(sCols.username, cleanUsername)
        .activeOnly()
        .compile(),
    );
  }

  // Checks whether a numeric staffCode is already assigned to another staff member in the brand
  async isStaffCodeTaken(
    brandId: string,
    staffCode: string,
    excludeStaffId?: string,
  ): Promise<boolean> {
    const sCols = BrandStaffTable.cols;
    const existing = await this.readRepo.findOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
        ])
        .whereEq(sCols.brandId, brandId)
        .whereEq(sCols.staffCode, staffCode)
        .activeOnly()
        .compile(),
    );
    return Boolean(existing && existing.id !== excludeStaffId);
  }

  // Loads v0 baseline state for a SQL-seeded or projected BrandStaff row before replaying PgEventStore
  async loadStaffMemberBaseline(staffId: string): Promise<StaffMemberAggregateState | undefined> {
    const sCols = BrandStaffTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
          sCols.brandId,
          sCols.name,
          sCols.username,
          sCols.staffCode,
          sCols.pinHash,
          sCols.roleId,
        ])
        .whereEq(sCols.id, staffId)
        .activeOnly()
        .compile(),
    );
    if (!row) return undefined;

    return {
      id: row.id,
      brandId: row.brandId,
      name: row.name,
      username: row.username,
      staffCode: row.staffCode,
      pinHash: row.pinHash,
      primaryRoleId: row.roleId,
    };
  }

  // Resolves branch metadata alongside its owning brand handle
  async findBranchWithBrand(branchId: string): Promise<{
    readonly branchId: string;
    readonly branchName: string;
    readonly brandId: string;
    readonly brandHandle: string;
  } | null> {
    const bCols = BrandBranchTable.cols;
    const rCols = BrandTable.cols;
    const branch = await this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
          bCols.brandId,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
    if (!branch) return null;

    const brand = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.handle,
        ])
        .whereEq(rCols.id, branch.brandId)
        .activeOnly()
        .compile(),
    );
    if (!brand) return null;

    return {
      branchId: branch.id,
      branchName: branch.name,
      brandId: branch.brandId,
      brandHandle: brand.handle,
    };
  }

  // Looks up brand activation flag, name, and handle by brandHandle for pairing validation
  async findBrandByHandleForPairing(brandHandle: string): Promise<{
    readonly id: string;
    readonly name: string;
    readonly handle: string;
    readonly isActiveOverride: boolean;
  } | null> {
    const rCols = BrandTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.name,
          rCols.handle,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.handle, brandHandle)
        .activeOnly()
        .compile(),
    );
  }

  // Looks up minimal brand identity fields by brandId
  async findBrandById(brandId: string): Promise<{
    readonly id: string;
    readonly handle: string;
  } | null> {
    const rCols = BrandTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.handle,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
  }

  // Lists active branches with IP allowlists for a brand during terminal pairing
  async listActiveBranchesForPairing(brandId: string): Promise<
    readonly {
      readonly id: string;
      readonly name: string;
      readonly branchKey: string;
      readonly allowedCidrs: string | null;
    }[]
  > {
    const bCols = BrandBranchTable.cols;
    return this.readRepo.findMany(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
          bCols.branchKey,
          bCols.allowedCidrs,
        ])
        .whereEq(bCols.brandId, brandId)
        .whereEq(bCols.isActive, true)
        .activeOnly()
        .compile(),
    );
  }

  // Looks up minimal branch identity fields by branchId
  async findBranchById(branchId: string): Promise<{
    readonly id: string;
    readonly name: string;
  } | null> {
    const bCols = BrandBranchTable.cols;
    return this.readRepo.findOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
        ])
        .whereEq(bCols.id, branchId)
        .activeOnly()
        .compile(),
    );
  }

  // Pure data lookup for a brand staff member by email, numeric staffCode, or username
  async findStaffForPairing(
    brandId: string,
    rawIdentifier: string,
  ): Promise<{
    readonly id: string;
    readonly name: string;
    readonly email: string | null;
    readonly phoneNumber: string | null;
  } | null> {
    const clean = rawIdentifier.trim().toLowerCase();
    const sCols = BrandStaffTable.cols;
    const builder = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
        sCols.name,
        sCols.email,
        sCols.phoneNumber,
      ])
      .whereEq(sCols.brandId, brandId)
      .activeOnly();

    if (clean.includes('@')) {
      builder.whereEq(sCols.email, clean);
    } else if (/^[0-9]+$/.test(clean)) {
      builder.whereEq(sCols.staffCode, clean);
    } else {
      builder.whereEq(sCols.username, clean);
    }

    return this.readRepo.findOne(builder.compile());
  }

  // Pure data check verifying whether a staff member has an active assignment on a branch
  async isStaffAssignedToBranch(staffId: string, branchId: string): Promise<boolean> {
    const aCols = StaffBranchAssignmentTable.cols;
    return this.readRepo.exists(
      sqlSelect(StaffBranchAssignmentTable)
        .select([
          aCols.id,
        ])
        .whereEq(aCols.staffId, staffId)
        .whereEq(aCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
  }

  // Checks if the current browser device token already belongs to an active terminal in the target branch
  async findSamePhysicalDevice(
    brandId: string,
    branchId: string,
    currentDeviceToken?: string | null,
  ): Promise<{
    readonly id: string;
    readonly deviceCode: string;
  } | null> {
    if (!currentDeviceToken || currentDeviceToken.trim().length < 16) return null;
    const currentHash = hashDeviceSecretToken(currentDeviceToken.trim());
    const dCols = PosTerminalDeviceTable.cols;
    return this.readRepo.findOne(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.deviceCode,
        ])
        .whereEq(dCols.tokenHash, currentHash)
        .whereEq(dCols.brandId, brandId)
        .whereEq(dCols.branchId, branchId)
        .whereEq(dCols.status, 'ACTIVE')
        .activeOnly()
        .compile(),
    );
  }

  // Verifies whether a terminal station label is already active within the branch
  async isTerminalLabelTaken(
    brandId: string,
    branchId: string,
    cleanLabel: string,
    excludeDeviceId?: string,
  ): Promise<boolean> {
    const dCols = PosTerminalDeviceTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.label,
          dCols.status,
        ])
        .whereEq(dCols.brandId, brandId)
        .whereEq(dCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );
    const lower = cleanLabel.trim().toLowerCase();
    return rows.some(
      (dev) =>
        dev.status === 'ACTIVE' &&
        dev.id !== excludeDeviceId &&
        dev.label.trim().toLowerCase() === lower,
    );
  }

  // Loads v0 baseline state for a PosTerminalDevice row before replaying PgEventStore
  async loadDeviceBaseline(deviceId: string): Promise<PosDeviceAggregateState | undefined> {
    const dCols = PosTerminalDeviceTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(PosTerminalDeviceTable).whereEq(dCols.id, deviceId).activeOnly().compile(),
    );
    if (!row) return undefined;

    return {
      id: row.id,
      brandId: row.brandId,
      branchId: row.branchId,
      deviceCode: row.deviceCode,
      terminalLabel: row.label,
      terminalMode: row.terminalMode as TerminalMode,
      status: row.status as PosDeviceStatus,
      pairedByStaffId: row.pairedByStaffId,
      revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
      revokedByStaffId: row.revokedBy,
    };
  }

  // Loads v0 baseline state for a DeviceProvisioningRequest row before replaying PgEventStore
  async loadProvisioningRequestBaseline(
    requestId: string,
  ): Promise<DeviceProvisioningState | undefined> {
    const pCols = DeviceProvisioningRequestTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(DeviceProvisioningRequestTable).whereEq(pCols.id, requestId).activeOnly().compile(),
    );
    if (!row) return undefined;

    return {
      id: row.id,
      brandId: row.brandId,
      branchId: row.branchId,
      requestedByStaffId: row.requestedByStaffId,
      quantity: row.quantity,
      terminalMode: row.terminalMode as TerminalMode,
      status: row.status === 'PRE_PROVISIONED' ? 'PRE_PROVISIONED' : 'REQUESTED',
    };
  }

  // Returns active saved addresses for deduplication and default-address selection
  async findCustomerAddresses(userId: string): Promise<
    readonly {
      readonly id: string;
      readonly postcodeSector: string;
      readonly streetAddress: string;
    }[]
  > {
    const aCols = CustomerAddressTable.cols;
    return this.readRepo.findMany(
      sqlSelect(CustomerAddressTable)
        .select([
          aCols.id,
          aCols.postcodeSector,
          aCols.streetAddress,
        ])
        .whereEq(aCols.userId, userId)
        .activeOnly()
        .compile(),
    );
  }

  // Checks if a specific saved address belongs to the customer and is not deleted
  async customerAddressExists(userId: string, addressId: string): Promise<boolean> {
    const aCols = CustomerAddressTable.cols;
    return this.readRepo.exists(
      sqlSelect(CustomerAddressTable)
        .select([
          aCols.id,
        ])
        .whereEq(aCols.id, addressId)
        .whereEq(aCols.userId, userId)
        .activeOnly()
        .compile(),
    );
  }
}
