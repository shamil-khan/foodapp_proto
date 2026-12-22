import {
  AccountTable,
  BrandBranchTable,
  BrandStaffTable,
  BrandTable,
  PosTerminalDeviceTable,
  StaffBranchAssignmentTable,
  StaffRoleTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
  UserTable,
} from '@foodapp/db';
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
  readonly name: string;
  readonly email: string | null;
  readonly passwordHash: string;
  readonly pinHash: string | null;
}

// Pure persistence & data-access repository for customer, POS staff, and platform admin auth
export class IamAuthRepository {
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  // Finds an active user account matching a normalized phone number
  async findUserByPhone(phoneNumber: string): Promise<CustomerUserRecord | null> {
    const uCols = UserTable.cols;
    return this.uow.queryOne(
      sqlSelect(UserTable)
        .select([
          uCols.id,
          uCols.name,
          uCols.email,
          uCols.phoneNumber,
          uCols.role,
        ])
        .whereEq(uCols.phoneNumber, phoneNumber)
        .activeOnly()
        .compile(),
    );
  }

  // Creates a prototype CUSTOMER user record for mobile-number login and returns its UUID
  async createPrototypeCustomer(params: {
    readonly email: string;
    readonly name: string;
    readonly phoneNumber: string;
  }): Promise<string | null> {
    const uCols = UserTable.cols;
    const created = await this.uow.queryOne(
      sqlInsert(UserTable)
        .values({
          email: params.email,
          name: params.name,
          phoneNumber: params.phoneNumber,
          phoneNumberVerified: false,
          role: 'CUSTOMER',
        })
        .returning([
          uCols.id,
        ])
        .compile(),
    );
    return created?.id ?? null;
  }

  // Looks up an active user by lowercase email for platform admin authentication
  async findUserByEmail(email: string): Promise<PlatformAdminUserRecord | null> {
    const uCols = UserTable.cols;
    return this.uow.queryOne(
      sqlSelect(UserTable)
        .select([
          uCols.id,
          uCols.email,
          uCols.name,
          uCols.role,
          uCols.banned,
        ])
        .whereEq(uCols.email, email)
        .activeOnly()
        .compile(),
    );
  }

  // Retrieves the credential provider password hash for a user account
  async findCredentialPasswordHash(userId: string): Promise<string | null> {
    const aCols = AccountTable.cols;
    const account = await this.uow.queryOne(
      sqlSelect(AccountTable)
        .select([
          aCols.password,
        ])
        .whereEq(aCols.userId, userId)
        .whereEq(aCols.providerId, 'credential')
        .compile(),
    );
    return account?.password ?? null;
  }

  // Looks up a brand by its subdomain handle
  async findBrandByHandle(brandHandle: string): Promise<AuthBrandRecord | null> {
    const rCols = BrandTable.cols;
    return this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.handle,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.handle, brandHandle)
        .activeOnly()
        .compile(),
    );
  }

  // Looks up a brand by primary UUID
  async findBrandById(brandId: string): Promise<AuthBrandRecord | null> {
    const rCols = BrandTable.cols;
    return this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.handle,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
  }

  // Updates lastSeenAt and activates PRE_PROVISIONED terminals when a valid device cookie presents
  async markDeviceSeen(deviceId: string, currentStatus: string, actorId: string): Promise<void> {
    const dCols = PosTerminalDeviceTable.cols;
    await this.uow.execute(
      sqlUpdate(PosTerminalDeviceTable)
        .set({
          lastSeenAt: new Date(),
          status: currentStatus === 'PRE_PROVISIONED' ? 'ACTIVE' : undefined,
        })
        .withAuditBump(actorId)
        .whereEq(dCols.id, deviceId)
        .whereNull(dCols.deletedAt)
        .compile(),
    );
  }

  // Finds an active (non-deleted) brand staff member by username or email identifier
  async findBrandStaffByIdentifier(
    brandId: string,
    identifier: string,
  ): Promise<AuthStaffRecord | null> {
    const sCols = BrandStaffTable.cols;
    const query = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
        sCols.brandId,
        sCols.staffCode,
        sCols.username,
        sCols.name,
        sCols.email,
        sCols.passwordHash,
        sCols.pinHash,
      ])
      .whereEq(sCols.brandId, brandId)
      .activeOnly();

    if (identifier.includes('@')) {
      query.whereEq(sCols.email, identifier);
    } else {
      query.whereEq(sCols.username, identifier);
    }

    return this.uow.queryOne(query.compile());
  }

  // Finds an active (non-deleted) brand staff member by their numeric POS station code
  async findBrandStaffByCode(brandId: string, staffCode: string): Promise<AuthStaffRecord | null> {
    const sCols = BrandStaffTable.cols;
    return this.uow.queryOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
          sCols.brandId,
          sCols.staffCode,
          sCols.username,
          sCols.name,
          sCols.email,
          sCols.passwordHash,
          sCols.pinHash,
        ])
        .whereEq(sCols.brandId, brandId)
        .whereEq(sCols.staffCode, staffCode)
        .activeOnly()
        .compile(),
    );
  }

  // Finds an active (non-deleted) brand staff member by primary UUID
  async findBrandStaffById(brandId: string, staffId: string): Promise<AuthStaffRecord | null> {
    const sCols = BrandStaffTable.cols;
    return this.uow.queryOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
          sCols.brandId,
          sCols.staffCode,
          sCols.username,
          sCols.name,
          sCols.email,
          sCols.passwordHash,
          sCols.pinHash,
        ])
        .whereEq(sCols.id, staffId)
        .whereEq(sCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
  }

  // Queries and hydrates all active branch + role assignments for a staff member within a brand
  async findAssignedBranchesForStaff(
    brandId: string,
    staffId: string,
  ): Promise<readonly StaffAssignedBranchDto[]> {
    const aCols = StaffBranchAssignmentTable.cols;
    const bCols = BrandBranchTable.cols;
    const roleCols = StaffRoleTable.cols;

    const assignments = await this.uow.queryMany(
      sqlSelect(StaffBranchAssignmentTable)
        .select([
          aCols.branchId,
          aCols.staffRoleId,
          aCols.isPrimary,
        ])
        .whereEq(aCols.staffId, staffId)
        .activeOnly()
        .compile(),
    );

    if (assignments.length === 0) {
      return [];
    }

    const branchIds = assignments.map((a) => a.branchId);
    const branches = await this.uow.queryMany(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
          bCols.branchKey,
          bCols.city,
          bCols.cityKey,
        ])
        .whereIn(bCols.id, branchIds)
        .whereEq(bCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );

    const roleIds = Array.from(new Set(assignments.map((a) => a.staffRoleId)));
    const roles = await this.uow.queryMany(
      sqlSelect(StaffRoleTable)
        .select([
          roleCols.id,
          roleCols.name,
        ])
        .whereIn(roleCols.id, roleIds)
        .activeOnly()
        .compile(),
    );

    const branchMap = new Map(
      branches.map((b) => [
        b.id,
        b,
      ]),
    );
    const roleMap = new Map(
      roles.map((r) => [
        r.id,
        r,
      ]),
    );

    const assignedBranches: StaffAssignedBranchDto[] = [];
    for (const assign of assignments) {
      const branch = branchMap.get(assign.branchId);
      const role = roleMap.get(assign.staffRoleId);
      if (!branch || !role) continue;
      assignedBranches.push({
        branchId: branch.id,
        branchName: branch.name,
        branchKey: branch.branchKey,
        city: branch.city,
        cityKey: branch.cityKey,
        roleId: role.id,
        roleName: role.name,
        isPrimary: assign.isPrimary,
      });
    }

    return assignedBranches;
  }
}
