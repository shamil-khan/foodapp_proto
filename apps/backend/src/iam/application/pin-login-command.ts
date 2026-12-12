import {
  BrandBranchTable,
  BrandStaffTable,
  BrandTable,
  type redisClient,
  StaffBranchAssignmentTable,
  StaffRoleTable,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { PosStaffSessionClaims, StaffAssignedBranchDto } from '@/iam/domain/auth-actor';
import {
  validateNumericPin,
  validateStaffCode,
  verifyNumericPin,
} from '@/iam/domain/device-pairing';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

type RedisClientType = typeof redisClient;

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_SECONDS = 15 * 60;

export interface LoginPosPinCommand extends Command<Result<PosStaffSessionClaims>> {
  readonly brandId: string;
  readonly activeBranchId: string;
  readonly staffCode: string;
  readonly pin: string;
}

export class LoginPosPinHandler
  implements CommandHandler<LoginPosPinCommand, Result<PosStaffSessionClaims>>
{
  private readonly uow: UnitOfWork;
  private readonly rolePermissionCache: RolePermissionCache;
  private readonly redis: RedisClientType;

  constructor(uow: UnitOfWork, rolePermissionCache: RolePermissionCache, redis: RedisClientType) {
    this.uow = uow;
    this.rolePermissionCache = rolePermissionCache;
    this.redis = redis;
  }

  private pinAttemptKey(brandId: string, staffCode: string): string {
    return `pos:pin:attempts:${brandId}:${staffCode}`;
  }

  private async ensureRedisOpen(): Promise<void> {
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
  }

  private async checkPinLockout(brandId: string, staffCode: string): Promise<DomainError | null> {
    await this.ensureRedisOpen();
    const raw = await this.redis.get(this.pinAttemptKey(brandId, staffCode));
    const attempts = raw ? Number.parseInt(raw, 10) : 0;
    if (attempts >= MAX_PIN_ATTEMPTS) {
      return new DomainError(
        'PIN_LOCKED',
        'Too many failed PIN attempts. Account locked for 15 minutes.',
        403,
      );
    }
    return null;
  }

  private async recordFailedPinAttempt(brandId: string, staffCode: string): Promise<DomainError> {
    await this.ensureRedisOpen();
    const key = this.pinAttemptKey(brandId, staffCode);
    const next = await this.redis.incr(key);
    await this.redis.expire(key, PIN_LOCKOUT_SECONDS);
    if (next >= MAX_PIN_ATTEMPTS) {
      return new DomainError(
        'PIN_LOCKED',
        'Too many failed PIN attempts. Account locked for 15 minutes.',
        403,
      );
    }
    return new DomainError('INVALID_PIN_LOGIN', 'Invalid Staff ID or PIN.', 401);
  }

  private async buildSessionClaims(params: {
    readonly staff: {
      readonly id: string;
      readonly brandId: string;
      readonly staffCode: string | null;
      readonly name: string;
      readonly email: string | null;
      readonly username: string | null;
    };
    readonly brand: {
      readonly handle: string;
    };
    readonly activeBranchId: string;
  }): Promise<Result<PosStaffSessionClaims>> {
    const aCols = StaffBranchAssignmentTable.cols;
    const assignments = await this.uow.queryMany(
      sqlSelect(StaffBranchAssignmentTable)
        .select([
          aCols.branchId,
          aCols.staffRoleId,
          aCols.isPrimary,
        ])
        .whereEq(aCols.staffId, params.staff.id)
        .activeOnly()
        .compile(),
    );

    const branchAssignment = assignments.find((a) => a.branchId === params.activeBranchId);
    if (!branchAssignment) {
      return err(
        new DomainError(
          'BRANCH_FORBIDDEN',
          'Staff member is not assigned to this terminal branch.',
          403,
        ),
      );
    }

    const bCols = BrandBranchTable.cols;
    const branches = await this.uow.queryMany(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
          bCols.branchKey,
          bCols.city,
          bCols.cityKey,
        ])
        .whereIn(
          bCols.id,
          assignments.map((a) => a.branchId),
        )
        .activeOnly()
        .compile(),
    );
    const branchMap = new Map(
      branches.map((b) => [
        b.id,
        b,
      ]),
    );
    const activeBranch = branchMap.get(params.activeBranchId);
    if (!activeBranch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Terminal branch not found.', 404));
    }

    const srCols = StaffRoleTable.cols;
    const roleRows = await this.uow.queryMany(
      sqlSelect(StaffRoleTable)
        .select([
          srCols.id,
          srCols.name,
        ])
        .whereIn(
          srCols.id,
          assignments.map((a) => a.staffRoleId),
        )
        .activeOnly()
        .compile(),
    );
    const roleNameMap = new Map(
      roleRows.map((r) => [
        r.id,
        r.name,
      ]),
    );

    const assignedBranches: StaffAssignedBranchDto[] = assignments
      .map((a) => {
        const br = branchMap.get(a.branchId);
        if (!br) return null;
        return {
          branchId: br.id,
          branchName: br.name,
          branchKey: br.branchKey,
          city: br.city,
          cityKey: br.cityKey,
          roleId: a.staffRoleId,
          roleName: roleNameMap.get(a.staffRoleId) ?? '',
          isPrimary: a.isPrimary,
        };
      })
      .filter((x): x is StaffAssignedBranchDto => x !== null);

    const effectivePermissions =
      await this.rolePermissionCache.getEffectivePermissionsForStaffBranch(
        params.staff.id,
        activeBranch.id,
      );

    const displayEmail =
      params.staff.email ??
      `${params.staff.username ?? params.staff.staffCode ?? params.staff.id.slice(0, 8)}@${params.brand.handle}.staff.local`;

    return ok({
      staffId: params.staff.id,
      brandId: params.staff.brandId,
      brandHandle: params.brand.handle,
      activeBranchId: activeBranch.id,
      activeBranchKey: activeBranch.branchKey,
      roleId: branchAssignment.staffRoleId,
      roleName: roleNameMap.get(branchAssignment.staffRoleId) ?? '',
      name: params.staff.name,
      email: displayEmail,
      permissions: effectivePermissions,
      assignedBranches,
    });
  }

  async execute(cmd: LoginPosPinCommand): Promise<Result<PosStaffSessionClaims>> {
    const codeRes = validateStaffCode(cmd.staffCode);
    if (!codeRes.ok) return codeRes;

    const pinRes = validateNumericPin(cmd.pin);
    if (!pinRes.ok) return pinRes;

    const lockError = await this.checkPinLockout(cmd.brandId, codeRes.value);
    if (lockError) return err(lockError);

    const rCols = BrandTable.cols;
    const brand = await this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.handle,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.id, cmd.brandId)
        .activeOnly()
        .compile(),
    );
    if (!brand?.isActiveOverride) {
      return err(new DomainError('TENANT_SUSPENDED', 'Brand account is suspended.', 403));
    }

    const sCols = BrandStaffTable.cols;
    const staff = await this.uow.queryOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
          sCols.brandId,
          sCols.staffCode,
          sCols.pinHash,
          sCols.name,
          sCols.email,
          sCols.username,
        ])
        .whereEq(sCols.brandId, brand.id)
        .whereEq(sCols.staffCode, codeRes.value)
        .activeOnly()
        .compile(),
    );

    if (!staff) {
      return err(await this.recordFailedPinAttempt(brand.id, codeRes.value));
    }
    if (!staff.pinHash) {
      return err(
        new DomainError(
          'PIN_NOT_CONFIGURED',
          'Staff PIN has not been set up yet. Ask a manager to set your PIN.',
          403,
        ),
      );
    }

    if (!verifyNumericPin(pinRes.value, staff.pinHash)) {
      return err(await this.recordFailedPinAttempt(brand.id, codeRes.value));
    }

    await this.redis.del(this.pinAttemptKey(brand.id, codeRes.value));

    return this.buildSessionClaims({
      staff,
      brand,
      activeBranchId: cmd.activeBranchId,
    });
  }
}
