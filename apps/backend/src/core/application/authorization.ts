import {
  CUSTOMER_PERMISSIONS,
  type FeatureModuleKey,
  type Permission,
  PLATFORM_ADMIN_PERMISSIONS,
} from '@foodapp/db';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { CompositeSpecification } from '@/core/patterns/specification';

/**
 * Identity origin of the current request:
 * - `POS_STAFF`: Brand employee authenticated via POS shift JWT (`pos_staff_token`), scoped to a brand & active branch.
 * - `CUSTOMER`: Consumer user authenticated via Better Auth (`User.role === 'CUSTOMER'`).
 * - `PLATFORM_STAFF`: Corporate platform employee authenticated via Better Auth (`User.role === 'PLATFORM_ADMIN'`).
 * - `SYSTEM_CRON`: Internal background worker context.
 * - `ANONYMOUS`: Unauthenticated public visitor (receives ZERO permissions).
 */
export type ActorSource = 'POS_STAFF' | 'CUSTOMER' | 'PLATFORM_STAFF' | 'SYSTEM_CRON' | 'ANONYMOUS';

/**
 * Request-scoped security & tenant context populated by auth middleware.
 * Permissions are explicitly bounded per actor type—never wildcarded across actors.
 */
export interface RequestContext {
  readonly requestId: string;
  readonly actorId: string;
  readonly actorSource: ActorSource;
  readonly brandId?: string;
  readonly branchId?: string;
  readonly roleId?: string;
  readonly roleName?: string;
  readonly activeModules?: readonly FeatureModuleKey[];
  permissions: readonly Permission[];
}

/**
 * Resolves strict, least-privilege default permissions for each actor type.
 * Unauthenticated (`ANONYMOUS`) actors receive an empty array (`[]`).
 */
export function resolveDefaultPermissionsForActor(params: {
  actorSource: ActorSource;
  resolvedBrandPermissions?: readonly Permission[];
}): readonly Permission[] {
  if (params.actorSource === 'ANONYMOUS') {
    return [];
  }

  // Clone static permission tuples without array spread operators
  if (params.actorSource === 'PLATFORM_STAFF') {
    return Array.from(PLATFORM_ADMIN_PERMISSIONS);
  }

  if (params.actorSource === 'CUSTOMER') {
    return Array.from(CUSTOMER_PERMISSIONS);
  }

  return params.resolvedBrandPermissions ?? [];
}

/**
 * Specification checking whether the actor holds a specific granular right.
 */
class HasPermissionSpec extends CompositeSpecification<{
  request: RequestContext;
  permission: Permission;
}> {
  isSatisfiedBy({
    request,
    permission,
  }: {
    request: RequestContext;
    permission: Permission;
  }): boolean {
    if (request.actorSource === 'ANONYMOUS') return false;
    return request.permissions.includes(permission);
  }
}

/**
 * Specification ensuring tenant isolation across brands.
 * PLATFORM_STAFF only satisfies this when explicitly elevated via an approved SupportTicket.
 */
class SameBrandSpec extends CompositeSpecification<{
  request: RequestContext;
  targetBrandId: string;
}> {
  isSatisfiedBy({
    request,
    targetBrandId,
  }: {
    request: RequestContext;
    targetBrandId: string;
  }): boolean {
    if (request.actorSource !== 'POS_STAFF' && request.actorSource !== 'PLATFORM_STAFF') {
      return false;
    }
    return request.brandId === targetBrandId;
  }
}

/**
 * Specification ensuring branch-level isolation within a multi-branch brand.
 * PLATFORM_STAFF only satisfies this when explicitly elevated via an approved SupportTicket.
 */
class SameBranchSpec extends CompositeSpecification<{
  request: RequestContext;
  targetBranchId: string;
}> {
  isSatisfiedBy({
    request,
    targetBranchId,
  }: {
    request: RequestContext;
    targetBranchId: string;
  }): boolean {
    // Elevated PLATFORM_STAFF with a brand-wide ticket (`branchId === undefined`) may access any
    // branch in that brand; branch-pinned tickets must match `targetBranchId` exactly.
    if (request.actorSource === 'PLATFORM_STAFF' && request.brandId) {
      return !request.branchId || request.branchId === targetBranchId;
    }
    return request.actorSource === 'POS_STAFF' && request.branchId === targetBranchId;
  }
}

/**
 * Specification ensuring a consumer user only accesses their own personal resources.
 */
class SameUserSpec extends CompositeSpecification<{
  request: RequestContext;
  targetUserId: string;
}> {
  isSatisfiedBy({
    request,
    targetUserId,
  }: {
    request: RequestContext;
    targetUserId: string;
  }): boolean {
    return request.actorSource === 'CUSTOMER' && request.actorId === targetUserId;
  }
}

/**
 * Anti-privilege-escalation Specification:
 * A user creating/editing a custom role or granting direct staff permissions can ONLY
 * delegate permissions that they personally hold in their own active permission set.
 */
class CanDelegatePermissionsSpec extends CompositeSpecification<{
  request: RequestContext;
  targetPermissions: readonly Permission[];
}> {
  isSatisfiedBy({
    request,
    targetPermissions,
  }: {
    request: RequestContext;
    targetPermissions: readonly Permission[];
  }): boolean {
    if (request.actorSource === 'ANONYMOUS') return false;
    const held = new Set<Permission>(request.permissions);
    return targetPermissions.every((perm) => held.has(perm));
  }
}

/**
 * Request-scoped Authorization Policy facade injected into command/query handlers
 * and HTTP controllers to enforce RBAC/PBAC + tenant/branch/user isolation.
 */
export class AuthorizationPolicy {
  private readonly request: RequestContext;
  private readonly hasPermissionSpec = new HasPermissionSpec();
  private readonly sameBrandSpec = new SameBrandSpec();
  private readonly sameBranchSpec = new SameBranchSpec();
  private readonly sameUserSpec = new SameUserSpec();
  private readonly canDelegateSpec = new CanDelegatePermissionsSpec();

  constructor(request: RequestContext) {
    this.request = request;
  }

  isPlatformAdmin(): boolean {
    return this.request.actorSource === 'PLATFORM_STAFF';
  }

  hasModule(moduleKey: FeatureModuleKey): boolean {
    if (this.isPlatformAdmin()) return true;
    return (this.request.activeModules ?? []).includes(moduleKey);
  }

  assertModuleEnabled(moduleKey: FeatureModuleKey): Result<void> {
    if (this.hasModule(moduleKey)) {
      return ok(undefined);
    }
    return err(
      new DomainError(
        'MODULE_NOT_ENABLED',
        `Module "${moduleKey}" is not enabled for this brand.`,
        403,
      ),
    );
  }

  hasPermission(permission: Permission): boolean {
    return this.hasPermissionSpec.isSatisfiedBy({
      request: this.request,
      permission,
    });
  }

  assertPermission(permission: Permission): Result<void, DomainError> {
    if (!this.hasPermission(permission)) {
      return err(
        new DomainError('INSUFFICIENT_RIGHTS', `Missing required right: ${permission}`, 403),
      );
    }
    return ok(undefined);
  }

  assertAnyPermission(permissions: readonly Permission[]): Result<void, DomainError> {
    if (permissions.some((perm) => this.hasPermission(perm))) {
      return ok(undefined);
    }
    return err(
      new DomainError(
        'INSUFFICIENT_RIGHTS',
        `Missing any required right: ${permissions.join(', ')}`,
        403,
      ),
    );
  }

  /**
   * Enforces brand tenant scope + optional granular right.
   * For PLATFORM_STAFF, requires an approved SupportTicket elevation matching `targetBrandId`.
   */
  assertBrandAccess(
    targetBrandId: string,
    requiredPermission?: Permission,
    elevatedPermission?: Permission,
  ): Result<void, DomainError> {
    const allowedTenant = this.sameBrandSpec.isSatisfiedBy({
      request: this.request,
      targetBrandId,
    });
    if (!allowedTenant) {
      return err(
        new DomainError('TENANT_FORBIDDEN', 'Access denied for target brand resource.', 403),
      );
    }
    if (this.isPlatformAdmin() && elevatedPermission) {
      return this.assertPermission(elevatedPermission);
    }
    return requiredPermission ? this.assertPermission(requiredPermission) : ok(undefined);
  }

  /**
   * Enforces active branch scope + optional granular right.
   * For PLATFORM_STAFF, requires an approved SupportTicket elevation matching `targetBranchId`.
   */
  assertBranchAccess(
    targetBranchId: string,
    requiredPermission?: Permission,
    elevatedPermission?: Permission,
  ): Result<void, DomainError> {
    const allowedBranch = this.sameBranchSpec.isSatisfiedBy({
      request: this.request,
      targetBranchId,
    });
    if (!allowedBranch) {
      return err(
        new DomainError(
          'BRANCH_FORBIDDEN',
          'Access denied for target branch. Switch active branch first.',
          403,
        ),
      );
    }
    if (this.isPlatformAdmin() && elevatedPermission) {
      return this.assertPermission(elevatedPermission);
    }
    return requiredPermission ? this.assertPermission(requiredPermission) : ok(undefined);
  }

  /**
   * Enforces anti-escalation when assigning permissions to custom roles or staff members.
   */
  assertCanDelegate(targetPermissions: readonly Permission[]): Result<void, DomainError> {
    if (
      !this.canDelegateSpec.isSatisfiedBy({
        request: this.request,
        targetPermissions,
      })
    ) {
      return err(
        new DomainError(
          'PRIVILEGE_ESCALATION_DENIED',
          'Cannot grant permissions that you do not personally hold.',
          403,
        ),
      );
    }
    return ok(undefined);
  }

  assertUserAccess(
    targetUserId: string,
    requiredPermission?: Permission,
  ): Result<void, DomainError> {
    const allowedUser = this.sameUserSpec.isSatisfiedBy({
      request: this.request,
      targetUserId,
    });
    if (!allowedUser) {
      return err(new DomainError('USER_FORBIDDEN', 'Access denied for target user resource.', 403));
    }
    return requiredPermission ? this.assertPermission(requiredPermission) : ok(undefined);
  }

  // Verifies the caller is an authenticated CUSTOMER actor
  assertCustomerActor(): Result<void> {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    return ok(undefined);
  }

  static getPlatformAdminRights(): readonly Permission[] {
    return PLATFORM_ADMIN_PERMISSIONS;
  }
}
