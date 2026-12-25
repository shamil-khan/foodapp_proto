import { env } from '@/config/env';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { EffectivePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { IdentityDirectory } from '@/iam/application/contracts/identity-directory';
import {
  buildPosStaffSessionClaims,
  type PosStaffSessionClaims,
  resolveActiveShiftBranch,
} from '@/iam/domain/auth-actor';

export interface LoginPosStaffCommand extends Command<PosStaffSessionClaims> {
  readonly brandHandle: string;
  readonly identifier?: string;
  readonly email?: string;
  readonly password: string;
  readonly branchId?: string;
}

// Authenticates a POS staff member by brand handle + email/username and resolves shift claims
export class LoginPosStaffCommandHandler
  implements CommandHandler<LoginPosStaffCommand, PosStaffSessionClaims>
{
  private readonly directory: IdentityDirectory;
  private readonly store: EffectivePermissionStore;
  private readonly crypto: CredentialCrypto;

  constructor(
    directory: IdentityDirectory,
    store: EffectivePermissionStore,
    cryptoService: CredentialCrypto,
  ) {
    this.directory = directory;
    this.store = store;
    this.crypto = cryptoService;
  }

  async execute(cmd: LoginPosStaffCommand): Promise<Result<PosStaffSessionClaims>> {
    const cleanHandle = cmd.brandHandle.trim().toLowerCase();
    const rawIdentifier = (cmd.identifier ?? cmd.email ?? '').trim().toLowerCase();
    if (!rawIdentifier) {
      return err(new DomainError('INVALID_CREDENTIALS', 'Invalid POS staff credentials.', 401));
    }

    // Verify target brand exists and is not suspended
    const brand = await this.directory.findBrandByHandle(cleanHandle);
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
    const staff = await this.directory.findBrandStaffByIdentifier(brand.id, rawIdentifier);
    if (!staff || !this.crypto.verifyStaffPasswordHash(cmd.password, staff.passwordHash)) {
      return err(new DomainError('INVALID_CREDENTIALS', 'Invalid POS staff credentials.', 401));
    }

    // Fetch active branch assignments and apply domain shift-branch selection policy
    const assignedBranches = await this.directory.findAssignedBranchesForStaff(brand.id, staff.id);
    const branchRes = resolveActiveShiftBranch({
      assignedBranches,
      requestedBranchId: cmd.branchId,
    });
    if (!branchRes.ok) return branchRes;

    const activeBranch = branchRes.value;

    // Resolve live effective permissions (role rights + direct ALLOW/DENY rules)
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
        permissions: effectivePermissions,
        assignedBranches,
        syntheticEmailDomain: env.syntheticEmailDomain,
      }),
    );
  }
}
