import type { RequestContext } from '@/container';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { type PosStaffSessionClaims, resolveActiveShiftBranch } from '@/iam/domain/auth-actor';
import type { IamAuthRepository } from '@/iam/infrastructure/iam-auth-repository';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

export interface SwitchPosBranchCommand extends Command<PosStaffSessionClaims> {
  readonly targetBranchId: string;
}

// Switches an active POS staff member's branch context and refreshes branch-scoped permissions
export class SwitchPosBranchCommandHandler
  implements CommandHandler<SwitchPosBranchCommand, PosStaffSessionClaims>
{
  private readonly authRepo: IamAuthRepository;
  private readonly rolePermissionCache: RolePermissionCache;
  private readonly request: RequestContext;

  constructor(
    authRepo: IamAuthRepository,
    rolePermissionCache: RolePermissionCache,
    request: RequestContext,
  ) {
    this.authRepo = authRepo;
    this.rolePermissionCache = rolePermissionCache;
    this.request = request;
  }

  async execute(cmd: SwitchPosBranchCommand): Promise<Result<PosStaffSessionClaims>> {
    if (this.request.actorSource !== 'POS_STAFF' || !this.request.brandId) {
      return err(new DomainError('UNAUTHORIZED', 'Active POS staff session required.', 401));
    }

    const brand = await this.authRepo.findBrandById(this.request.brandId);
    if (!brand?.isActiveOverride) {
      return err(new DomainError('TENANT_SUSPENDED', 'Brand account is not active.', 403));
    }

    // findBrandStaffById filters deletedAt IS NULL via .activeOnly()
    const staff = await this.authRepo.findBrandStaffById(brand.id, this.request.actorId);
    if (!staff) {
      return err(new DomainError('UNAUTHORIZED', 'Staff account not found.', 401));
    }

    // Verify staff has an active assignment on the requested target branch
    const assignedBranches = await this.authRepo.findAssignedBranchesForStaff(brand.id, staff.id);
    const branchRes = resolveActiveShiftBranch({
      assignedBranches,
      requestedBranchId: cmd.targetBranchId,
      requireExplicitMatch: true,
    });
    if (!branchRes.ok) return branchRes;

    const activeBranch = branchRes.value;

    // Reload effective permissions scoped to the newly selected branch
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
