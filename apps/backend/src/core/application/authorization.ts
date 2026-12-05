import {
  CUSTOMER_PERMISSIONS,
  type Permission,
  PLATFORM_ADMIN_PERMISSIONS,
  type TenantRole,
} from '@foodapp/db';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { CompositeSpecification } from '@/core/patterns/specification';

/**
 * Four-actor security classification plus internal background worker identity:
 * - `ANONYMOUS`: Unauthenticated storefront/public caller.
 * - `CUSTOMER`: Consumer Mobile + OTP account (scoped strictly to own `actorId`).
 * - `POS_STAFF`: Restaurant staff shift login (scoped to assigned `restaurantId` & `branchId`).
 * - `PLATFORM_STAFF`: Corporate platform operator (`restaurantId`/`branchId` remain undefined
 *   until elevated by an approved JIT support ticket or API gateway claim).
 * - `SYSTEM_CRON`: Internal async saga / domain event worker scope.
 */
export type ActorSource = 'POS_STAFF' | 'CUSTOMER' | 'PLATFORM_STAFF' | 'SYSTEM_CRON' | 'ANONYMOUS';

/**
 * Request security & telemetry context attached to every Inferdi DI scope.
 * Base identity is resolved by `createInitDiScope` (`iam`), and may be elevated for a single
 * request by `supportElevationMiddleware` (`support`) when `X-Support-Ticket-Id` is presented.
 */
export interface RequestContext {
  readonly requestId: string;
  readonly actorId: string;
  readonly actorSource: ActorSource;
  readonly restaurantId?: string;
  readonly branchId?: string;
  readonly roleId?: string;
  readonly tenantRole?: TenantRole;
  permissions: readonly Permission[];
}

export function resolveDefaultPermissionsForActor(params: {
  actorSource: ActorSource;
  resolvedTenantPermissions?: readonly Permission[];
}): readonly Permission[] {
  if (params.actorSource === 'ANONYMOUS') {
    return [];
  }

  if (params.actorSource === 'PLATFORM_STAFF') {
    return [
      ...PLATFORM_ADMIN_PERMISSIONS,
    ];
  }

  if (params.actorSource === 'CUSTOMER') {
    return [
      ...CUSTOMER_PERMISSIONS,
    ];
  }

  return params.resolvedTenantPermissions ?? [];
}

/**
 * Specification checking whether the current actor possesses a specific permission.
 */
export class HasPermissionSpec extends CompositeSpecification<{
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
 * Specification enforcing multi-tenant brand isolation across all repository and handler layers.
 */
export class SameRestaurantSpec extends CompositeSpecification<{
  request: RequestContext;
  targetRestaurantId: string;
}> {
  isSatisfiedBy({
    request,
    targetRestaurantId,
  }: {
    request: RequestContext;
    targetRestaurantId: string;
  }): boolean {
    // Only POS_STAFF (assigned brand) or PLATFORM_STAFF (elevated via approved JIT support ticket)
    // may operate on brand-scoped resources; un-elevated PLATFORM_STAFF has `restaurantId === undefined`.
    if (request.actorSource !== 'POS_STAFF' && request.actorSource !== 'PLATFORM_STAFF') {
      return false;
    }
    return request.restaurantId === targetRestaurantId;
  }
}

/**
 * Specification enforcing restaurant branch isolation.
 */
export class SameBranchSpec extends CompositeSpecification<{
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
    if (request.actorSource === 'PLATFORM_STAFF' && request.restaurantId) {
      return !request.branchId || request.branchId === targetBranchId;
    }
    return request.actorSource === 'POS_STAFF' && request.branchId === targetBranchId;
  }
}

/**
 * Specification enforcing consumer self-ownership isolation.
 */
export class SameUserSpec extends CompositeSpecification<{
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
    // Business logins (`POS_STAFF` / `PLATFORM_STAFF`) never act as consumer wallet owners.
    return request.actorSource === 'CUSTOMER' && request.actorId === targetUserId;
  }
}

/**
 * Anti-escalation specification ensuring an actor can only delegate permissions they already hold.
 */
export class CanDelegatePermissionsSpec extends CompositeSpecification<{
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
 * Request-scoped PBAC & multi-tenant boundary evaluator injected into CQRS buses,
 * application command/query handlers, and HTTP route guards.
 */
export class AuthorizationPolicy {
  private readonly request: RequestContext;
  private readonly hasPermissionSpec = new HasPermissionSpec();
  private readonly sameRestaurantSpec = new SameRestaurantSpec();
  private readonly sameBranchSpec = new SameBranchSpec();
  private readonly sameUserSpec = new SameUserSpec();
  private readonly canDelegateSpec = new CanDelegatePermissionsSpec();

  constructor(request: RequestContext) {
    this.request = request;
  }

  isPlatformAdmin(): boolean {
    return this.request.actorSource === 'PLATFORM_STAFF';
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
   * Verifies tenant isolation for a target `restaurantId` and enforces either:
   * - `elevatedPermission` when the actor is an elevated `PLATFORM_STAFF` session, or
   * - `requiredPermission` when the actor is tenant `POS_STAFF`.
   */
  assertRestaurantAccess(
    targetRestaurantId: string,
    requiredPermission?: Permission,
    elevatedPermission?: Permission,
  ): Result<void, DomainError> {
    const allowedTenant = this.sameRestaurantSpec.isSatisfiedBy({
      request: this.request,
      targetRestaurantId,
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
   * Verifies branch isolation for a target `branchId` and enforces either:
   * - `elevatedPermission` when the actor is an elevated `PLATFORM_STAFF` session, or
   * - `requiredPermission` when the actor is tenant `POS_STAFF`.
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
   * Prevents privilege escalation when creating/updating staff roles or direct permission overrides.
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

  static getPlatformAdminRights(): readonly Permission[] {
    return PLATFORM_ADMIN_PERMISSIONS;
  }
}
