import * as crypto from 'node:crypto';
import {
  AccountTable,
  BrandBranchTable,
  BrandStaffTable,
  CUSTOMER_PERMISSIONS,
  PLATFORM_ADMIN_PERMISSIONS,
  StaffBranchAssignmentTable,
  StaffRoleTable,
  sqlInsert,
  sqlSelect,
  type UnitOfWork,
  UserTable,
} from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler, Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { CustomerSessionClaims, PlatformStaffSessionClaims } from '@/iam/domain/auth-actor';
import { hashNumericPin, validateNumericPin, validateStaffCode } from '@/iam/domain/device-pairing';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

function verifyPassword(plainPassword: string, storedHash: string | null): boolean {
  if (!plainPassword || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length === 2) {
    const [salt, keyHex] = parts;
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derivedKey = crypto.scryptSync(plainPassword, salt, keyBuffer.length);
    return keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey);
  }
  return false;
}

export interface LoginCustomerPhoneCommand extends Command<Result<CustomerSessionClaims>> {
  readonly phoneNumber: string;
  readonly name?: string;
}

export class LoginCustomerPhoneHandler
  implements CommandHandler<LoginCustomerPhoneCommand, Result<CustomerSessionClaims>>
{
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(cmd: LoginCustomerPhoneCommand): Promise<Result<CustomerSessionClaims>> {
    if (process.env.NODE_ENV === 'production') {
      return err(
        new DomainError(
          'OTP_VERIFICATION_REQUIRED',
          'SMS OTP verification is required in production.',
          403,
        ),
      );
    }

    const normalizedPhone = cmd.phoneNumber.trim().replace(/\s+/g, '');
    const digits = normalizedPhone.replace(/[^0-9]/g, '');
    if (digits.length < 7) {
      return err(new DomainError('INVALID_PHONE', 'Enter a valid mobile number.', 400));
    }

    const uCols = UserTable.cols;
    const existingQ = sqlSelect(UserTable)
      .select([
        uCols.id,
        uCols.name,
        uCols.phoneNumber,
        uCols.role,
      ])
      .whereEq(uCols.phoneNumber, normalizedPhone)
      .activeOnly()
      .compile();
    const existing = await this.uow.queryOne(existingQ);

    if (existing) {
      if (existing.role !== 'CUSTOMER') {
        return err(
          new DomainError(
            'FORBIDDEN',
            'Mobile number belongs to a non-customer platform account.',
            403,
          ),
        );
      }
      return ok({
        customerId: existing.id,
        phoneNumber: existing.phoneNumber ?? normalizedPhone,
        name: existing.name,
        permissions: CUSTOMER_PERMISSIONS,
      });
    }
    const displayName = cmd.name?.trim() || `Guest ${digits.slice(-4)}`;
    const syntheticEmail = `${digits}@phone.foodapp.local`;
    const ins = sqlInsert(UserTable)
      .values({
        email: syntheticEmail,
        name: displayName,
        phoneNumber: normalizedPhone,
        phoneNumberVerified: false,
        role: 'CUSTOMER',
      })
      .returning([
        uCols.id,
      ])
      .compile();
    const created = await this.uow.queryOne(ins);
    if (!created) {
      throw new Error('Failed to create prototype customer account');
    }

    return ok({
      customerId: created.id,
      phoneNumber: normalizedPhone,
      name: displayName,
      permissions: CUSTOMER_PERMISSIONS,
    });
  }
}

export interface LoginPlatformAdminCommand extends Command<Result<PlatformStaffSessionClaims>> {
  readonly email: string;
  readonly password: string;
}

export class LoginPlatformAdminHandler
  implements CommandHandler<LoginPlatformAdminCommand, Result<PlatformStaffSessionClaims>>
{
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(cmd: LoginPlatformAdminCommand): Promise<Result<PlatformStaffSessionClaims>> {
    const cleanEmail = cmd.email.trim().toLowerCase();
    const uCols = UserTable.cols;
    const uQ = sqlSelect(UserTable)
      .select([
        uCols.id,
        uCols.email,
        uCols.name,
        uCols.role,
        uCols.banned,
      ])
      .whereEq(uCols.email, cleanEmail)
      .activeOnly()
      .compile();
    const user = await this.uow.queryOne(uQ);
    if (user?.role !== 'PLATFORM_ADMIN') {
      return err(
        new DomainError('INVALID_CREDENTIALS', 'Invalid platform admin credentials.', 401),
      );
    }
    if (user.banned) {
      return err(new DomainError('ACCOUNT_BANNED', 'Platform admin account is suspended.', 403));
    }

    const aCols = AccountTable.cols;
    const accQ = sqlSelect(AccountTable)
      .select([
        aCols.password,
      ])
      .whereEq(aCols.userId, user.id)
      .whereEq(aCols.providerId, 'credential')
      .compile();
    const acc = await this.uow.queryOne(accQ);
    const isSeededDevAdmin =
      process.env.NODE_ENV !== 'production' && !acc?.password && cmd.password.length >= 6;
    if (!isSeededDevAdmin && !verifyPassword(cmd.password, acc?.password ?? null)) {
      return err(
        new DomainError('INVALID_CREDENTIALS', 'Invalid platform admin credentials.', 401),
      );
    }

    return ok({
      platformStaffId: user.id,
      email: user.email,
      name: user.name,
      permissions: PLATFORM_ADMIN_PERMISSIONS,
    });
  }
}

export interface CreatePosStaffCommand
  extends Command<
    Result<{
      readonly staffId: string;
      readonly username: string;
      readonly staffCode: string | null;
    }>
  > {
  readonly brandId: string;
  readonly name: string;
  readonly username: string;
  readonly password: string;
  readonly staffCode?: string;
  readonly pin?: string;
  readonly branchId: string;
  readonly roleId: string;
}

export class CreatePosStaffHandler
  implements
    CommandHandler<
      CreatePosStaffCommand,
      Result<{
        readonly staffId: string;
        readonly username: string;
        readonly staffCode: string | null;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly rolePermissionCache: RolePermissionCache;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    authz: AuthorizationPolicy,
    rolePermissionCache: RolePermissionCache,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.authz = authz;
    this.rolePermissionCache = rolePermissionCache;
    this.request = request;
  }

  private async resolveOptionalPinCredentials(
    brandId: string,
    rawStaffCode?: string,
    rawPin?: string,
  ): Promise<
    Result<{
      readonly staffCode: string | null;
      readonly pinHash: string | null;
    }>
  > {
    if (rawPin !== undefined && rawStaffCode === undefined) {
      return err(
        new DomainError(
          'MISSING_STAFF_CODE',
          'A numeric staffCode (e.g., 102) is required when setting an initial PIN.',
          400,
        ),
      );
    }

    let resolvedCode: string | null = null;
    if (rawStaffCode !== undefined) {
      const codeRes = validateStaffCode(rawStaffCode);
      if (!codeRes.ok) return codeRes;
      resolvedCode = codeRes.value;

      const sCols = BrandStaffTable.cols;
      const codeConflict = await this.uow.queryOne(
        sqlSelect(BrandStaffTable)
          .select([
            sCols.id,
          ])
          .whereEq(sCols.brandId, brandId)
          .whereEq(sCols.staffCode, resolvedCode)
          .activeOnly()
          .compile(),
      );
      if (codeConflict) {
        return err(
          new DomainError(
            'STAFF_CODE_TAKEN',
            `Staff code "${resolvedCode}" is already assigned to another staff member.`,
            409,
          ),
        );
      }
    }

    let resolvedPinHash: string | null = null;
    if (rawPin !== undefined) {
      const pinRes = validateNumericPin(rawPin);
      if (!pinRes.ok) return pinRes;
      resolvedPinHash = hashNumericPin(pinRes.value);
    }

    return ok({
      staffCode: resolvedCode,
      pinHash: resolvedPinHash,
    });
  }

  async execute(cmd: CreatePosStaffCommand): Promise<
    Result<{
      readonly staffId: string;
      readonly username: string;
      readonly staffCode: string | null;
    }>
  > {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'staff:manage');
    if (!access.ok) return access;

    const cleanUsername = cmd.username.trim().toLowerCase();
    const sCols = BrandStaffTable.cols;
    const dupQ = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
      ])
      .whereEq(sCols.brandId, cmd.brandId)
      .whereEq(sCols.username, cleanUsername)
      .activeOnly()
      .compile();
    if (await this.uow.exists(dupQ)) {
      return err(
        new DomainError('USERNAME_TAKEN', `Username "${cleanUsername}" is already taken.`, 409),
      );
    }

    const pinCredsRes = await this.resolveOptionalPinCredentials(
      cmd.brandId,
      cmd.staffCode,
      cmd.pin,
    );
    if (!pinCredsRes.ok) return pinCredsRes;

    const bCols = BrandBranchTable.cols;
    const bQ = sqlSelect(BrandBranchTable)
      .select([
        bCols.id,
      ])
      .whereEq(bCols.id, cmd.branchId)
      .whereEq(bCols.brandId, cmd.brandId)
      .activeOnly()
      .compile();
    if (!(await this.uow.exists(bQ))) {
      return err(
        new DomainError('BRANCH_FORBIDDEN', 'Target branch does not belong to brand.', 403),
      );
    }

    const rCols = StaffRoleTable.cols;
    const rQ = sqlSelect(StaffRoleTable)
      .select([
        rCols.id,
        rCols.brandId,
        rCols.name,
      ])
      .whereEq(rCols.id, cmd.roleId)
      .activeOnly()
      .compile();
    const targetRole = await this.uow.queryOne(rQ);
    if (targetRole?.brandId !== cmd.brandId) {
      return err(new DomainError('ROLE_NOT_FOUND', 'Role not found in this brand.', 404));
    }

    const rolePerms = await this.rolePermissionCache.getPermissionsForRole(targetRole.id);
    const delegateCheck = this.authz.assertCanDelegate(rolePerms);
    if (!delegateCheck.ok) return delegateCheck;

    const staffId = await this.uow.transaction(async (tx) => {
      const insStaff = sqlInsert(BrandStaffTable)
        .values({
          brandId: cmd.brandId,
          staffCode: pinCredsRes.value.staffCode,
          pinHash: pinCredsRes.value.pinHash,
          email: null,
          username: cleanUsername,
          passwordHash: hashPassword(cmd.password),
          name: cmd.name.trim(),
          roleId: targetRole.id,
          createdBy: this.request.actorId,
          updatedBy: this.request.actorId,
        })
        .returning([
          sCols.id,
        ])
        .compile();
      const row = await tx.queryOne(insStaff);
      const newStaffId = row?.id;
      if (!newStaffId) throw new Error('Failed to insert BrandStaff');

      const insAssign = sqlInsert(StaffBranchAssignmentTable)
        .values({
          staffId: newStaffId,
          branchId: cmd.branchId,
          staffRoleId: targetRole.id,
          isPrimary: true,
          createdBy: this.request.actorId,
          updatedBy: this.request.actorId,
        })
        .compile();
      await tx.execute(insAssign);
      return newStaffId;
    });

    return ok({
      staffId,
      username: cleanUsername,
      staffCode: pinCredsRes.value.staffCode,
    });
  }
}

export interface BrandStaffItemDto {
  id: string;
  name: string;
  staffCode: string | null;
  hasPinConfigured: boolean;
  username: string | null;
  email: string | null;
  phoneNumber: string | null;
  roleId: string | null;
  assignments: Array<{
    branchId: string;
    roleId: string;
    isPrimary: boolean;
  }>;
}

export interface ListPosStaffQuery extends Query<BrandStaffItemDto[]> {
  readonly brandId: string;
}

export class ListPosStaffHandler implements QueryHandler<ListPosStaffQuery, BrandStaffItemDto[]> {
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListPosStaffQuery): Promise<BrandStaffItemDto[]> {
    const access = this.authz.assertBrandAccess(query.brandId, 'staff:manage');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const sCols = BrandStaffTable.cols;
    const sQ = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
        sCols.name,
        sCols.staffCode,
        sCols.pinHash,
        sCols.username,
        sCols.email,
        sCols.phoneNumber,
        sCols.roleId,
      ])
      .whereEq(sCols.brandId, query.brandId)
      .activeOnly()
      .orderBy(sCols.name, 'ASC')
      .compile();
    const staffRows = await this.readRepo.findMany(sQ);
    if (staffRows.length === 0) return [];

    const aCols = StaffBranchAssignmentTable.cols;
    const aQ = sqlSelect(StaffBranchAssignmentTable)
      .select([
        aCols.staffId,
        aCols.branchId,
        aCols.staffRoleId,
        aCols.isPrimary,
      ])
      .whereIn(
        aCols.staffId,
        staffRows.map((s) => s.id),
      )
      .activeOnly()
      .compile();
    const assignRows = await this.readRepo.findMany(aQ);
    const assignByStaff = new Map<
      string,
      Array<{
        branchId: string;
        roleId: string;
        isPrimary: boolean;
      }>
    >();
    for (const a of assignRows) {
      const list = assignByStaff.get(a.staffId) ?? [];
      list.push({
        branchId: a.branchId,
        roleId: a.staffRoleId,
        isPrimary: a.isPrimary,
      });
      assignByStaff.set(a.staffId, list);
    }

    return staffRows.map((s) => ({
      id: s.id,
      name: s.name,
      staffCode: s.staffCode,
      hasPinConfigured: Boolean(s.pinHash),
      username: s.username,
      email: s.email,
      phoneNumber: s.phoneNumber,
      roleId: s.roleId,
      assignments: assignByStaff.get(s.id) ?? [],
    }));
  }
}
