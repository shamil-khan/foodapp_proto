import * as crypto from 'node:crypto';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { type PosStaffSessionClaims, resolveActiveShiftBranch } from '@/iam/domain/auth-actor';
import type { IamAuthRepository } from '@/iam/infrastructure/iam-auth-repository';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

export interface LoginPosStaffCommand extends Command<PosStaffSessionClaims> {
  readonly brandHandle: string;
  readonly identifier?: string;
  readonly email?: string;
  readonly password: string;
  readonly branchId?: string;
}

// Constant-time scrypt password verification (with dev-mode $2 mock seed bypass)
function verifyStaffPassword(plainPassword: string, storedHash: string): boolean {
  if (!plainPassword || !storedHash) return false;
  const parts = storedHash.split(':');
  if (parts.length === 2) {
    const [salt, keyHex] = parts;
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derivedKey = crypto.scryptSync(plainPassword, salt, keyBuffer.length);
    return keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey);
  }
  if (process.env.NODE_ENV !== 'production' && storedHash.startsWith('$2')) {
    return plainPassword.length >= 6;
  }
  return false;
}

// Authenticates a POS staff member by brand handle + email/username and resolves shift claims
export class LoginPosStaffCommandHandler
  implements CommandHandler<LoginPosStaffCommand, PosStaffSessionClaims>
{
  private readonly authRepo: IamAuthRepository;
  private readonly rolePermissionCache: RolePermissionCache;

  constructor(authRepo: IamAuthRepository, rolePermissionCache: RolePermissionCache) {
    this.authRepo = authRepo;
    this.rolePermissionCache = rolePermissionCache;
  }

  async execute(cmd: LoginPosStaffCommand): Promise<Result<PosStaffSessionClaims>> {
    const cleanHandle = cmd.brandHandle.trim().toLowerCase();
    const rawIdentifier = (cmd.identifier ?? cmd.email ?? '').trim().toLowerCase();
    if (!rawIdentifier) {
      return err(new DomainError('INVALID_CREDENTIALS', 'Invalid POS staff credentials.', 401));
    }

    // Verify target brand exists and is not suspended
    const brand = await this.authRepo.findBrandByHandle(cleanHandle);
    if (!brand) {
      return err(new DomainError('INVALID_CREDENTIALS', 'Invalid POS staff credentials.', 401));
    }
    if (!brand.isActiveOverride) {
      return err(
        new DomainError(
          'TENANT_SUSPENDED',
          'This brand account is currently suspended. Contact platform support.',
          403,
        ),
      );
    }

    // findBrandStaffByIdentifier filters deletedAt IS NULL via .activeOnly()
    const staff = await this.authRepo.findBrandStaffByIdentifier(brand.id, rawIdentifier);
    if (!staff || !verifyStaffPassword(cmd.password, staff.passwordHash)) {
      return err(new DomainError('INVALID_CREDENTIALS', 'Invalid POS staff credentials.', 401));
    }

    // Fetch active branch assignments and apply domain shift-branch selection policy
    const assignedBranches = await this.authRepo.findAssignedBranchesForStaff(brand.id, staff.id);
    const branchRes = resolveActiveShiftBranch({
      assignedBranches,
      requestedBranchId: cmd.branchId,
    });
    if (!branchRes.ok) return branchRes;

    const activeBranch = branchRes.value;

    // Resolve live effective permissions (role rights + direct ALLOW/DENY rules)
    const effectivePermissions =
      await this.rolePermissionCache.getEffectivePermissionsForStaffBranch(
        staff.id,
        activeBranch.branchId,
      );

    const displayEmail =
      staff.email ?? `${staff.username ?? staff.id.slice(0, 8)}@${brand.handle}.staff.local`;

    return ok({
      staffId: staff.id,
      brandId: staff.brandId,
      brandHandle: brand.handle,
      activeBranchId: activeBranch.branchId,
      activeBranchKey: activeBranch.branchKey,
      roleId: activeBranch.roleId,
      roleName: activeBranch.roleName,
      name: staff.name,
      email: displayEmail,
      permissions: effectivePermissions,
      assignedBranches,
    });
  }
}
