import {
  RestaurantBranchTable,
  RestaurantStaffTable,
  RestaurantTable,
  StaffBranchAssignmentTable,
  StaffRoleTable,
  sqlSelect,
  type TenantRole,
  type UnitOfWork,
} from '@foodapp/db';
import type { RequestContext } from '@/container';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { PosStaffSessionClaims, StaffAssignedBranchDto } from '@/iam/domain/auth-actor';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

export interface SwitchPosBranchCommand extends Command<Result<PosStaffSessionClaims>> {
  readonly targetBranchId: string;
}

export class SwitchPosBranchHandler
  implements CommandHandler<SwitchPosBranchCommand, Result<PosStaffSessionClaims>>
{
  private readonly uow: UnitOfWork;
  private readonly rolePermissionCache: RolePermissionCache;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, rolePermissionCache: RolePermissionCache, request: RequestContext) {
    this.uow = uow;
    this.rolePermissionCache = rolePermissionCache;
    this.request = request;
  }

  async execute(cmd: SwitchPosBranchCommand): Promise<Result<PosStaffSessionClaims>> {
    if (this.request.actorSource !== 'POS_STAFF' || !this.request.restaurantId) {
      return err(new DomainError('UNAUTHORIZED', 'Active POS staff session required.', 401));
    }

    const rCols = RestaurantTable.cols;
    const brand = await this.uow.queryOne(
      sqlSelect(RestaurantTable)
        .select([
          rCols.id,
          rCols.handle,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.id, this.request.restaurantId)
        .activeOnly()
        .compile(),
    );
    if (!brand?.isActiveOverride) {
      return err(new DomainError('TENANT_SUSPENDED', 'Brand account is not active.', 403));
    }

    const sCols = RestaurantStaffTable.cols;
    const staff = await this.uow.queryOne(
      sqlSelect(RestaurantStaffTable)
        .select([
          sCols.id,
          sCols.restaurantId,
          sCols.email,
          sCols.username,
          sCols.name,
          sCols.role,
        ])
        .whereEq(sCols.id, this.request.actorId)
        .whereEq(sCols.restaurantId, brand.id)
        .activeOnly()
        .compile(),
    );
    if (!staff) {
      return err(new DomainError('UNAUTHORIZED', 'Staff account not found.', 401));
    }
    const aCols = StaffBranchAssignmentTable.cols;
    const assignments = await this.uow.queryMany(
      sqlSelect(StaffBranchAssignmentTable)
        .select([
          aCols.branchId,
          aCols.staffRoleId,
          aCols.isPrimary,
        ])
        .whereEq(aCols.staffId, staff.id)
        .activeOnly()
        .compile(),
    );

    const targetAssignment = assignments.find((a) => a.branchId === cmd.targetBranchId);
    if (!targetAssignment) {
      return err(
        new DomainError(
          'BRANCH_FORBIDDEN',
          'Staff member is not assigned to the requested branch.',
          403,
        ),
      );
    }

    const bCols = RestaurantBranchTable.cols;
    const branches = await this.uow.queryMany(
      sqlSelect(RestaurantBranchTable)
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

    const targetBranch = branchMap.get(cmd.targetBranchId);
    if (!targetBranch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Target branch does not exist.', 404));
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
          roleName: roleNameMap.get(a.staffRoleId) ?? staff.role,
          isPrimary: a.isPrimary,
        };
      })
      .filter((x): x is StaffAssignedBranchDto => x !== null);

    const effectivePermissions =
      await this.rolePermissionCache.getEffectivePermissionsForStaffBranch(
        staff.id,
        targetBranch.id,
      );

    const displayEmail =
      staff.email ?? `${staff.username ?? staff.id.slice(0, 8)}@${brand.handle}.staff.local`;

    return ok({
      staffId: staff.id,
      restaurantId: staff.restaurantId,
      brandHandle: brand.handle,
      activeBranchId: targetBranch.id,
      activeBranchKey: targetBranch.branchKey,
      roleId: targetAssignment.staffRoleId,
      role: staff.role as TenantRole,
      name: staff.name,
      email: displayEmail,
      permissions: effectivePermissions,
      assignedBranches,
    });
  }
}
