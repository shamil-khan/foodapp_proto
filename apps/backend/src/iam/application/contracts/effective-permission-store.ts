import type { Permission, PlatformPermission } from '@/core/domain/shared-types';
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

// Outbound contract for resolving and invalidating internal platform staff role permissions
export interface PlatformRolePermissionStore {
  getPermissionsForPlatformRole(roleId: string): Promise<readonly PlatformPermission[]>;
  getPermissionsForPlatformUser(userId: string): Promise<readonly PlatformPermission[]>;
  invalidatePlatformRole(roleId: string): Promise<void>;
}
