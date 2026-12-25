import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { CUSTOMER_PERMISSIONS, type Permission } from '@/core/domain/shared-types';
import { SyntheticEmail } from '@/iam/domain/synthetic-email';

export type ActorSource = 'ANONYMOUS' | 'CUSTOMER' | 'POS_STAFF' | 'PLATFORM_STAFF';

export interface StaffAssignedBranchDto {
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly city: string;
  readonly cityKey: string;
  readonly roleId: string;
  readonly roleName: string;
  readonly isPrimary: boolean;
}

export interface PosStaffSessionClaims {
  readonly staffId: string;
  readonly brandId: string;
  readonly brandHandle: string;
  readonly activeBranchId: string;
  readonly activeBranchKey: string;
  readonly roleId: string;
  readonly roleName: string;
  readonly name: string;
  readonly email: string;
  readonly permissions: readonly Permission[];
  readonly assignedBranches: readonly StaffAssignedBranchDto[];
}

export interface CustomerSessionClaims {
  readonly customerId: string;
  readonly phoneNumber: string;
  readonly email: string;
  readonly name: string;
  readonly permissions: readonly Permission[];
}

export interface PlatformStaffSessionClaims {
  readonly platformStaffId: string;
  readonly email: string;
  readonly name: string;
  readonly permissions: readonly Permission[];
}

// Pure domain policy selecting the active shift branch from a staff member's assigned branches
export function resolveActiveShiftBranch(params: {
  readonly assignedBranches: readonly StaffAssignedBranchDto[];
  readonly requestedBranchId?: string;
  readonly requireExplicitMatch?: boolean;
}): Result<StaffAssignedBranchDto> {
  if (params.assignedBranches.length === 0) {
    return err(
      new DomainError('NO_BRANCH_ASSIGNED', 'Staff member has no active branch assignments.', 403),
    );
  }

  if (params.requestedBranchId) {
    const matched = params.assignedBranches.find((b) => b.branchId === params.requestedBranchId);
    if (!matched) {
      return err(
        new DomainError(
          'BRANCH_FORBIDDEN',
          'Staff member is not assigned to the target branch.',
          403,
        ),
      );
    }
    return ok(matched);
  }

  if (params.requireExplicitMatch) {
    return err(
      new DomainError('BRANCH_FORBIDDEN', 'Target branch is required for this shift session.', 403),
    );
  }

  const chosen = params.assignedBranches.find((b) => b.isPrimary) ?? params.assignedBranches[0];
  if (!chosen) {
    return err(
      new DomainError('NO_BRANCH_ASSIGNED', 'Staff member has no active branch assignments.', 403),
    );
  }

  return ok(chosen);
}

export function buildCustomerSessionClaims(params: {
  readonly customerId: string;
  readonly phoneNumber: string;
  readonly explicitEmail?: string | null;
  readonly name: string;
  readonly syntheticEmailDomain: string;
}): CustomerSessionClaims {
  const email =
    params.explicitEmail?.trim() ||
    SyntheticEmail.forCustomerPhone(params.phoneNumber, params.syntheticEmailDomain).value;
  return {
    customerId: params.customerId,
    phoneNumber: params.phoneNumber,
    email,
    name: params.name,
    permissions: CUSTOMER_PERMISSIONS,
  };
}

export function buildPosStaffSessionClaims(params: {
  readonly staffId: string;
  readonly brandId: string;
  readonly brandHandle: string;
  readonly activeBranch: StaffAssignedBranchDto;
  readonly name: string;
  readonly explicitEmail?: string | null;
  readonly username?: string | null;
  readonly staffCode?: string | null;
  readonly permissions: readonly Permission[];
  readonly assignedBranches: readonly StaffAssignedBranchDto[];
  readonly syntheticEmailDomain: string;
}): PosStaffSessionClaims {
  const email = SyntheticEmail.forBranchStaff(
    params.explicitEmail,
    params.username ?? params.staffCode,
    params.staffId,
    params.brandHandle,
    params.syntheticEmailDomain,
  ).value;
  return {
    staffId: params.staffId,
    brandId: params.brandId,
    brandHandle: params.brandHandle,
    activeBranchId: params.activeBranch.branchId,
    activeBranchKey: params.activeBranch.branchKey,
    roleId: params.activeBranch.roleId,
    roleName: params.activeBranch.roleName,
    name: params.name,
    email,
    permissions: params.permissions,
    assignedBranches: params.assignedBranches,
  };
}

export function resolveStaffActorEmail(params: {
  readonly explicitEmail?: string | null;
  readonly username?: string | null;
  readonly staffId: string;
  readonly syntheticEmailDomain: string;
}): string {
  return SyntheticEmail.forStaffActor(
    params.explicitEmail,
    params.username,
    params.staffId,
    params.syntheticEmailDomain,
  ).value;
}

export function resolveBrandOwnerEmail(params: {
  readonly explicitEmail?: string;
  readonly username?: string;
  readonly ownerStaffId: string;
  readonly syntheticEmailDomain: string;
}): string {
  return SyntheticEmail.forBrandOwner(
    params.explicitEmail,
    params.username,
    params.ownerStaffId,
    params.syntheticEmailDomain,
  ).value;
}
