import { env } from '@/config/env';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { RedisClientType } from '@/core/di/core-tokens';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { EffectivePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { IdentityDirectory } from '@/iam/application/contracts/identity-directory';
import {
  buildPosStaffSessionClaims,
  type PosStaffSessionClaims,
  resolveActiveShiftBranch,
} from '@/iam/domain/auth-actor';
import { validateNumericPin, validateStaffCode } from '@/iam/domain/terminal-pairing';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_SECONDS = 15 * 60;

export interface LoginPosPinCommand extends Command<PosStaffSessionClaims> {
  readonly brandId: string;
  readonly activeBranchId: string;
  readonly staffCode: string;
  readonly pin: string;
}

// Authenticates POS staff via numeric staffCode + PIN bound to a paired terminal branch
export class LoginPosPinCommandHandler
  implements CommandHandler<LoginPosPinCommand, PosStaffSessionClaims>
{
  private readonly directory: IdentityDirectory;
  private readonly store: EffectivePermissionStore;
  private readonly crypto: CredentialCrypto;
  private readonly redis: RedisClientType;

  constructor(
    directory: IdentityDirectory,
    store: EffectivePermissionStore,
    crypto: CredentialCrypto,
    redis: RedisClientType,
  ) {
    this.directory = directory;
    this.store = store;
    this.crypto = crypto;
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

  // Blocks PIN login for 15 minutes once 5 consecutive failed attempts occur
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

  // Increments failed PIN counter in Redis and returns 403 PIN_LOCKED on the 5th failure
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

  async execute(cmd: LoginPosPinCommand): Promise<Result<PosStaffSessionClaims>> {
    const codeRes = validateStaffCode(cmd.staffCode);
    if (!codeRes.ok) return codeRes;

    const pinRes = validateNumericPin(cmd.pin);
    if (!pinRes.ok) return pinRes;

    const lockError = await this.checkPinLockout(cmd.brandId, codeRes.value);
    if (lockError) return err(lockError);

    const brand = await this.directory.findBrandById(cmd.brandId);
    if (!brand?.isActiveOverride) {
      return err(new DomainError('TENANT_SUSPENDED', 'Brand account is suspended.', 403));
    }

    // findBrandStaffByCode filters deletedAt IS NULL via .activeOnly()
    const staff = await this.directory.findBrandStaffByCode(brand.id, codeRes.value);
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

    if (!this.crypto.verifyNumericPin(pinRes.value, staff.pinHash)) {
      return err(await this.recordFailedPinAttempt(brand.id, codeRes.value));
    }

    // Clear lockout counter after successful PIN login
    await this.redis.del(this.pinAttemptKey(brand.id, codeRes.value));

    // Verify staff member holds an assignment on the paired terminal branch
    const assignedBranches = await this.directory.findAssignedBranchesForStaff(brand.id, staff.id);
    const branchRes = resolveActiveShiftBranch({
      assignedBranches,
      requestedBranchId: cmd.activeBranchId,
      requireExplicitMatch: true,
    });
    if (!branchRes.ok) return branchRes;

    const activeBranch = branchRes.value;
    const effectivePermissions = await this.store.getEffectivePermissionsForStaffBranch(
      staff.id,
      activeBranch.branchId,
    );

    return ok(
      buildPosStaffSessionClaims({
        staffId: staff.id,
        brandId: staff.brandId,
        brandHandle: brand.handle,
        activeBranch,
        name: staff.fullName,
        explicitEmail: staff.email,
        username: staff.username,
        staffCode: staff.staffCode,
        permissions: effectivePermissions,
        assignedBranches,
        syntheticEmailDomain: env.syntheticEmailDomain,
      }),
    );
  }
}
