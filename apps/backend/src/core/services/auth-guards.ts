import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandTable,
  type FeatureModuleKey,
  type Permission,
  PosTerminalDeviceTable,
  sqlSelect,
} from '@foodapp/db';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { isDevicePairingGateEnforced } from '@/config/env';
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
  private readonly allowedRoles?: readonly string[];

  constructor(allowedRoles?: readonly string[]) {
    super();
    this.allowedRoles = allowedRoles;
  }

  evaluate({ request }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource !== 'POS_STAFF' || !request.roleName) {
      return deny(401, 'UNAUTHORIZED', 'Unauthorized: POS staff shift login required');
    }
    if (this.allowedRoles && !this.allowedRoles.includes(request.roleName)) {
      return deny(403, 'FORBIDDEN', 'Forbidden: Insufficient brand staff role');
    }
    return ALLOW;
  }
}

class ModuleEnabledPolicy extends BaseGuardPolicy {
  private readonly moduleKey: FeatureModuleKey;

  constructor(moduleKey: FeatureModuleKey) {
    super();
    this.moduleKey = moduleKey;
  }

  evaluate({ request, authz }: GuardEvaluationContext): GuardOutcome {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const check = authz.assertModuleEnabled(this.moduleKey);
    if (!check.ok) {
      return deny(403, check.error.code, check.error.message);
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
 *   tenant elevation scope (`request.brandId` populated upstream by `supportElevationMiddleware`
 *   or an API gateway). Prevents platform admins from bypassing tenant consent unilaterally even
 *   though `PLATFORM_ADMIN_PERMISSIONS` includes `platform:support:*` scopes by default.
 * - For all other authenticated actors: requires at least one of `tenantPermissions`.
 */
class BrandOrElevatedPermissionPolicy extends BaseGuardPolicy {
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
      if (!request.brandId) {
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
 * Resolves whether paired-terminal enforcement is active for the current HTTP request.
 * Supports per-request `X-Enforce-Device-Gate` override, `POS_ENFORCE_DEVICE_PAIRING` env var,
 * and defaults to fail-closed (`true`) in production.
 */
function isDevicePairingEnforcementActive(c: Context<AppEnv>): boolean {
  const overrideHeader = c.req.header('X-Enforce-Device-Gate')?.trim().toLowerCase();
  if (overrideHeader === 'true' || overrideHeader === '1') return true;
  if (overrideHeader === 'false' || overrideHeader === '0') return false;

  return isDevicePairingGateEnforced();
}

function extractPosHostHandle(rawHost?: string | null): string | null {
  if (!rawHost) return null;
  const hostOnly = rawHost.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? '';
  const match = /^pos-([a-z0-9-]+)\./i.exec(hostOnly);
  return match?.[1] ? match[1].toLowerCase() : null;
}

class PairedTerminalPolicy extends BaseGuardPolicy {
  async evaluate({ request, httpContext }: GuardEvaluationContext): Promise<GuardOutcome> {
    if (request.actorSource === 'ANONYMOUS') {
      return deny(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (request.actorSource === 'PLATFORM_STAFF') {
      return ALLOW;
    }

    const rawDeviceToken =
      getCookie(httpContext, 'pos_device_token') ??
      httpContext.req.header('X-Pos-Device-Token')?.trim() ??
      null;

    // In dev/test when enforcement is disabled and no token is attached, bypass with zero friction.
    if (!isDevicePairingEnforcementActive(httpContext) && !rawDeviceToken) {
      return ALLOW;
    }

    if (!rawDeviceToken || rawDeviceToken.trim().length < 16) {
      return deny(
        403,
        'DEVICE_UNPAIRED',
        'Terminal must be paired to a branch before accessing operational POS routes.',
      );
    }

    return this.verifyPairedDevice(request, httpContext, rawDeviceToken.trim());
  }

  private async verifyPairedDevice(
    request: RequestContext,
    httpContext: Context<AppEnv>,
    rawDeviceToken: string,
  ): Promise<GuardOutcome> {
    const tokenHash = crypto.createHash('sha256').update(rawDeviceToken).digest('hex');
    const uow = httpContext.var.di.get('uow');
    const dCols = PosTerminalDeviceTable.cols;
    const device = await uow.queryOne(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.brandId,
          dCols.branchId,
          dCols.status,
        ])
        .whereEq(dCols.tokenHash, tokenHash)
        .activeOnly()
        .compile(),
    );

    if (!device) {
      return deny(403, 'DEVICE_UNPAIRED', 'Terminal pairing token is invalid or unrecognized.');
    }
    if (device.status === 'REVOKED') {
      return deny(403, 'DEVICE_REVOKED', 'This terminal has been revoked by a manager.');
    }

    return this.verifyBrandAndBranchScope(request, httpContext, device);
  }

  private async verifyBrandAndBranchScope(
    request: RequestContext,
    httpContext: Context<AppEnv>,
    device: {
      readonly brandId: string;
      readonly branchId: string;
    },
  ): Promise<GuardOutcome> {
    const uow = httpContext.var.di.get('uow');
    const rCols = BrandTable.cols;
    const bCols = BrandBranchTable.cols;

    const [brand, branch] = await Promise.all([
      uow.queryOne(
        sqlSelect(BrandTable)
          .select([
            rCols.handle,
            rCols.isActiveOverride,
          ])
          .whereEq(rCols.id, device.brandId)
          .activeOnly()
          .compile(),
      ),
      uow.queryOne(
        sqlSelect(BrandBranchTable)
          .select([
            bCols.isActive,
          ])
          .whereEq(bCols.id, device.branchId)
          .whereEq(bCols.brandId, device.brandId)
          .activeOnly()
          .compile(),
      ),
    ]);

    if (!brand?.isActiveOverride) {
      return deny(403, 'DEVICE_SUSPENDED', 'Brand tenant is inactive or suspended.');
    }

    const hostHandle = extractPosHostHandle(
      httpContext.req.header('x-forwarded-host') ?? httpContext.req.header('host') ?? null,
    );
    if (hostHandle && brand.handle.toLowerCase() !== hostHandle) {
      return deny(
        403,
        'DEVICE_TENANT_MISMATCH',
        'Terminal belongs to a different restaurant brand than this POS host.',
      );
    }
    if (request.brandId && request.brandId !== device.brandId) {
      return deny(
        403,
        'DEVICE_TENANT_MISMATCH',
        'Authenticated staff belongs to a different brand than this paired terminal.',
      );
    }

    if (!branch?.isActive) {
      return deny(403, 'DEVICE_SUSPENDED', 'Assigned terminal branch is inactive.');
    }

    return ALLOW;
  }
}

export const AuthPolicy = {
  customer: (): AccessGuardPolicy => new CustomerActorPolicy(),
  platformStaff: (): AccessGuardPolicy => new PlatformStaffActorPolicy(),
  posStaff: (allowedRoles?: readonly string[]): AccessGuardPolicy =>
    new PosStaffActorPolicy(allowedRoles),
  pairedTerminal: (): AccessGuardPolicy => new PairedTerminalPolicy(),
  moduleEnabled: (moduleKey: FeatureModuleKey): AccessGuardPolicy =>
    new ModuleEnabledPolicy(moduleKey),
  permission: (permission: Permission): AccessGuardPolicy => new PermissionPolicy(permission),
  anyPermission: (...permissions: readonly Permission[]): AccessGuardPolicy =>
    new AnyPermissionPolicy(permissions),
  brandOrElevatedPermission: (
    elevatedPermission: Permission,
    ...tenantPermissions: readonly Permission[]
  ): AccessGuardPolicy =>
    new BrandOrElevatedPermissionPolicy(elevatedPermission, tenantPermissions),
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
