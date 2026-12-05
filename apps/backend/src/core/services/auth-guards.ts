import type { Permission, TenantRole } from '@foodapp/db';
import type { Context, MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '@/container';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';

export type GuardOutcome =
  | {
      readonly allowed: true;
    }
  | {
      readonly allowed: false;
      readonly status: 401 | 403;
      readonly code: string;
      readonly error: string;
    };

export interface GuardEvaluationContext {
  readonly request: RequestContext;
  readonly authz: AuthorizationPolicy;
  readonly httpContext: Context<AppEnv>;
}

/**
 * Composable HTTP route-level authorization policy (`Specification` / `Policy` pattern).
 * Supports boolean `.and()` / `.or()` combinators and runs fail-fast before OpenAPI
 * payload validation or controller resolution.
 */
export interface AccessGuardPolicy {
  evaluate(ctx: GuardEvaluationContext): Promise<GuardOutcome> | GuardOutcome;
  and(other: AccessGuardPolicy): AccessGuardPolicy;
  or(other: AccessGuardPolicy): AccessGuardPolicy;
}

function deny(status: 401 | 403, code: string, error: string): GuardOutcome {
  return {
    allowed: false,
    status,
    code,
    error,
  };
}

const ALLOW: GuardOutcome = {
  allowed: true,
};

abstract class BaseGuardPolicy implements AccessGuardPolicy {
  abstract evaluate(ctx: GuardEvaluationContext): Promise<GuardOutcome> | GuardOutcome;

  and(other: AccessGuardPolicy): AccessGuardPolicy {
    return new AndGuardPolicy(this, other);
  }

  or(other: AccessGuardPolicy): AccessGuardPolicy {
    return new OrGuardPolicy(this, other);
  }
}

class AndGuardPolicy extends BaseGuardPolicy {
  private readonly left: AccessGuardPolicy;
  private readonly right: AccessGuardPolicy;

  constructor(left: AccessGuardPolicy, right: AccessGuardPolicy) {
    super();
    this.left = left;
    this.right = right;
  }

  async evaluate(ctx: GuardEvaluationContext): Promise<GuardOutcome> {
    const first = await this.left.evaluate(ctx);
    if (!first.allowed) return first;
    return this.right.evaluate(ctx);
  }
}

class OrGuardPolicy extends BaseGuardPolicy {
  private readonly left: AccessGuardPolicy;
  private readonly right: AccessGuardPolicy;

  constructor(left: AccessGuardPolicy, right: AccessGuardPolicy) {
    super();
    this.left = left;
    this.right = right;
  }

  async evaluate(ctx: GuardEvaluationContext): Promise<GuardOutcome> {
    const first = await this.left.evaluate(ctx);
    if (first.allowed) return first;
    return this.right.evaluate(ctx);
  }
}

class CustomerActorPolicy extends BaseGuardPolicy {
  evaluate({ request }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Unauthorized: Customer session required');
    }
    if (request.actorSource !== 'CUSTOMER') {
      return deny(403, 'FORBIDDEN', 'Forbidden: Business staff accounts cannot act as customers');
    }
    return ALLOW;
  }
}

class PlatformStaffActorPolicy extends BaseGuardPolicy {
  evaluate({ request }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Unauthorized: Platform staff session required');
    }
    if (request.actorSource !== 'PLATFORM_STAFF') {
      return deny(403, 'FORBIDDEN', 'Forbidden: Platform staff privileges required');
    }
    return ALLOW;
  }
}

class PosStaffActorPolicy extends BaseGuardPolicy {
  private readonly allowedTenantRoles?: readonly TenantRole[];

  constructor(allowedTenantRoles?: readonly TenantRole[]) {
    super();
    this.allowedTenantRoles = allowedTenantRoles;
  }

  evaluate({ request }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource !== 'POS_STAFF' || !request.tenantRole) {
      return deny(401, 'UNAUTHORIZED', 'Unauthorized: POS staff shift login required');
    }
    if (this.allowedTenantRoles && !this.allowedTenantRoles.includes(request.tenantRole)) {
      return deny(403, 'FORBIDDEN', 'Forbidden: Insufficient restaurant staff role');
    }
    return ALLOW;
  }
}

class PermissionPolicy extends BaseGuardPolicy {
  private readonly permission: Permission;

  constructor(permission: Permission) {
    super();
    this.permission = permission;
  }

  evaluate({ request, authz }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const check = authz.assertPermission(this.permission);
    if (!check.ok) {
      return deny(403, check.error.code, check.error.message);
    }
    return ALLOW;
  }
}

class AnyPermissionPolicy extends BaseGuardPolicy {
  private readonly permissions: readonly Permission[];

  constructor(permissions: readonly Permission[]) {
    super();
    this.permissions = permissions;
  }

  evaluate({ request, authz }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const check = authz.assertAnyPermission(this.permissions);
    if (!check.ok) {
      return deny(403, check.error.code, check.error.message);
    }
    return ALLOW;
  }
}

/**
 * Dual-mode tenant vs. elevated platform staff policy:
 * - When `actorSource === 'PLATFORM_STAFF'`: requires `elevatedPermission` AND an active
 *   tenant elevation scope (`request.restaurantId` populated upstream by `supportElevationMiddleware`
 *   or an API gateway). Prevents platform admins from bypassing tenant consent unilaterally even
 *   though `PLATFORM_ADMIN_PERMISSIONS` includes `platform:support:*` scopes by default.
 * - For all other authenticated actors: requires at least one of `tenantPermissions`.
 */
class TenantOrElevatedPermissionPolicy extends BaseGuardPolicy {
  private readonly elevatedPermission: Permission;
  private readonly tenantPermissions: readonly Permission[];

  constructor(elevatedPermission: Permission, tenantPermissions: readonly Permission[]) {
    super();
    this.elevatedPermission = elevatedPermission;
    this.tenantPermissions = tenantPermissions;
  }

  evaluate({ request, authz }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (authz.isPlatformAdmin()) {
      const permCheck = authz.assertPermission(this.elevatedPermission);
      if (!permCheck.ok) {
        return deny(403, permCheck.error.code, permCheck.error.message);
      }
      if (!request.restaurantId) {
        return deny(
          403,
          'ELEVATED_TENANT_SCOPE_REQUIRED',
          'Platform staff intervention requires an approved tenant elevation session (X-Support-Ticket-Id).',
        );
      }
      return ALLOW;
    }
    const check = authz.assertAnyPermission(this.tenantPermissions);
    if (!check.ok) {
      return deny(403, check.error.code, check.error.message);
    }
    return ALLOW;
  }
}

/**
 * Declarative factory for HTTP route access policies used across bounded context routers.
 */
export const AuthPolicy = {
  customer: (): AccessGuardPolicy => new CustomerActorPolicy(),
  platformStaff: (): AccessGuardPolicy => new PlatformStaffActorPolicy(),
  posStaff: (allowedTenantRoles?: readonly TenantRole[]): AccessGuardPolicy =>
    new PosStaffActorPolicy(allowedTenantRoles),
  permission: (permission: Permission): AccessGuardPolicy => new PermissionPolicy(permission),
  anyPermission: (...permissions: readonly Permission[]): AccessGuardPolicy =>
    new AnyPermissionPolicy(permissions),
  tenantOrElevatedPermission: (
    elevatedPermission: Permission,
    ...tenantPermissions: readonly Permission[]
  ): AccessGuardPolicy =>
    new TenantOrElevatedPermissionPolicy(elevatedPermission, tenantPermissions),
} as const;

/**
 * Wraps an `AccessGuardPolicy` into a Hono middleware that returns 401/403 JSON
 * immediately upon denial without resolving downstream controllers.
 */
export function guard(policy: AccessGuardPolicy): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const outcome = await policy.evaluate({
      request: c.var.di.get('request'),
      authz: c.var.di.get('authz'),
      httpContext: c,
    });

    if (!outcome.allowed) {
      return c.json(
        {
          code: outcome.code,
          error: outcome.error,
        },
        outcome.status,
      );
    }

    await next();
  });
}
