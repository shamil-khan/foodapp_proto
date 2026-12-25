import { env } from '@/config/env';
import type { RequestContext } from '@/container';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { EffectivePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { IdentityDirectory } from '@/iam/application/contracts/identity-directory';
import {
  buildPosStaffSessionClaims,
  type PosStaffSessionClaims,
  resolveActiveShiftBranch,
} from '@/iam/domain/auth-actor';

export interface SwitchPosBranchCommand extends Command<PosStaffSessionClaims> {
  readonly targetBranchId: string;
}

// Switches an active POS staff member's branch context and refreshes branch-scoped permissions
export class SwitchPosBranchCommandHandler
  implements CommandHandler<SwitchPosBranchCommand, PosStaffSessionClaims>
{
  private readonly directory: IdentityDirectory;
  private readonly store: EffectivePermissionStore;
  private readonly request: RequestContext;

  constructor(
    directory: IdentityDirectory,
    store: EffectivePermissionStore,
    request: RequestContext,
  ) {
    this.directory = directory;
    this.store = store;
    this.request = request;
  }

  async execute(cmd: SwitchPosBranchCommand): Promise<Result<PosStaffSessionClaims>> {
    if (this.request.actorSource !== 'POS_STAFF' || !this.request.brandId) {
      return err(new DomainError('UNAUTHORIZED', 'Active POS staff session required.', 401));
    }

    const brand = await this.directory.findBrandById(this.request.brandId);
    if (!brand?.isActiveOverride) {
      return err(new DomainError('TENANT_SUSPENDED', 'Brand account is not active.', 403));
    }

    // findBrandStaffById filters deletedAt IS NULL via .activeOnly()
    const staff = await this.directory.findBrandStaffById(brand.id, this.request.actorId);
    if (!staff) {
      return err(new DomainError('UNAUTHORIZED', 'Staff account not found.', 401));
    }

    // Verify staff has an active assignment on the requested target branch
    const assignedBranches = await this.directory.findAssignedBranchesForStaff(brand.id, staff.id);
    const branchRes = resolveActiveShiftBranch({
      assignedBranches,
      requestedBranchId: cmd.targetBranchId,
      requireExplicitMatch: true,
    });
    if (!branchRes.ok) return branchRes;

    const activeBranch = branchRes.value;

    // Reload effective permissions scoped to the newly selected branch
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
