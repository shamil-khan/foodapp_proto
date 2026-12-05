import * as crypto from 'node:crypto';
import type { PlatformRole } from '@foodapp/db';
import { ANONYMOUS_ACTOR_ID } from '@foodapp/db';
import { inferdiHono } from '@inferdi/hono';
import type { Context } from 'hono';
import type { AppEnv, RequestContext, rootContainer } from '@/container';
import {
  type ActorSource,
  resolveDefaultPermissionsForActor,
} from '@/core/application/authorization';
import { auth } from '@/iam/infrastructure/better-auth';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';
import { AppLogger } from '@/logger';

const posTokenService = new PosTokenService();
const appUserTokenService = new AppUserTokenService();

/**
 * Resolves the base actor identity for every incoming HTTP request in priority order:
 * 1. `PosTokenService` (`POS_STAFF` shift token) — hydrates live PBAC permissions from
 *    Redis-backed `RolePermissionCache` (`StaffRole` + `StaffDirectPermission` ALLOW/DENY rules).
 * 2. `AppUserTokenService` — resolves bearer token claims for mobile/app clients.
 * 3. Better Auth session cookie — maps `PLATFORM_ADMIN` -> `PLATFORM_STAFF` and
 *    consumer users -> `CUSTOMER`.
 * 4. Fallback -> `ANONYMOUS` with empty permissions (`[]`).
 *
 * Note: `PLATFORM_STAFF` starts with `restaurantId: undefined` and `branchId: undefined`.
 * If the request carries an approved `X-Support-Ticket-Id`, downstream `supportElevationMiddleware`
 * validates the ticket and elevates `RequestContext` before route guards execute.
 */
async function resolveBaseActorContext(
  c: Context,
  requestId: string,
  roleCache: RolePermissionCache,
): Promise<RequestContext> {
  const posClaims = await posTokenService.verifyRequestToken(c);
  if (posClaims) {
    const livePermissions =
      posClaims.staffId && posClaims.activeBranchId
        ? await roleCache.getEffectivePermissionsForStaffBranch(
            posClaims.staffId,
            posClaims.activeBranchId,
          )
        : posClaims.permissions;

    return {
      requestId,
      actorId: posClaims.staffId,
      actorSource: 'POS_STAFF',
      restaurantId: posClaims.restaurantId,
      branchId: posClaims.activeBranchId,
      roleId: posClaims.roleId,
      tenantRole: posClaims.role,
      permissions: resolveDefaultPermissionsForActor({
        actorSource: 'POS_STAFF',
        resolvedTenantPermissions: livePermissions,
      }),
    };
  }

  const appUserClaims = await appUserTokenService.verifyUserToken(c);
  if (appUserClaims) {
    return {
      requestId,
      actorId: appUserClaims.userId,
      actorSource: appUserClaims.actorSource,
      permissions: resolveDefaultPermissionsForActor({
        actorSource: appUserClaims.actorSource,
      }),
    };
  }

  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });
  if (session?.user) {
    const userWithRole = session.user as {
      role?: string;
    };
    const dbRole = (userWithRole.role as PlatformRole) ?? 'CUSTOMER';
    // Corporate-email PLATFORM_ADMIN maps to PLATFORM_STAFF; Mobile+OTP CUSTOMER maps to CUSTOMER
    const actorSource: ActorSource = dbRole === 'PLATFORM_ADMIN' ? 'PLATFORM_STAFF' : 'CUSTOMER';
    return {
      requestId,
      actorId: session.user.id,
      actorSource,
      permissions: resolveDefaultPermissionsForActor({
        actorSource,
      }),
    };
  }

  return {
    requestId,
    actorId: ANONYMOUS_ACTOR_ID,
    actorSource: 'ANONYMOUS',
    permissions: [],
  };
}

/**
 * Creates the root Hono middleware that spawns a fresh request-scoped Inferdi DI container
 * (`c.var.di`) bound to the resolved `RequestContext` and correlation `AppLogger`.
 */
export function createInitDiScope(container: typeof rootContainer) {
  return inferdiHono<typeof rootContainer, AppEnv, ReturnType<typeof rootContainer.createScope>>({
    container,
    createScope: async (root, c) => {
      const requestId = c.get('requestId') ?? c.req.header('X-Request-Id') ?? crypto.randomUUID();
      c.header('X-Request-Id', requestId);

      const roleCache: RolePermissionCache = root.get('rolePermissionCache');
      const context = await resolveBaseActorContext(c, requestId, roleCache);

      return root.createScope({
        request: context,
        log: new AppLogger(requestId),
      });
    },
  });
}
