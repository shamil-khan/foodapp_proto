import type { Permission } from '@foodapp/db';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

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
