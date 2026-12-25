import type { Permission } from '@/core/domain/shared-types';
import type { DirectPermissionPolicyRule } from '@/iam/domain/permission-evaluator';

// Outbound contract for resolving and invalidating effective PBAC role & direct permissions
export interface EffectivePermissionStore {
  getPermissionsForRole(roleId: string): Promise<readonly Permission[]>;
  getDirectRulesForStaffBranch(
    staffId: string,
    branchId: string,
  ): Promise<readonly DirectPermissionPolicyRule[]>;
  getEffectivePermissionsForStaffBranch(
    staffId: string,
    branchId: string,
  ): Promise<readonly Permission[]>;
  invalidateRole(roleId: string): Promise<void>;
  invalidateStaffBranch(staffId: string, branchId: string): Promise<void>;
}
