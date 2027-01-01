import * as crypto from 'node:crypto';
import type { PlatformUserRole } from '@foodapp/db';
import { ANONYMOUS_ACTOR_ID } from '@foodapp/db';
import { inferdiHono } from '@inferdi/hono';
import type { Context } from 'hono';
import type { AppEnv, RequestContext, rootContainer } from '@/container';
import {
  type ActorSource,
  resolveDefaultPermissionsForActor,
} from '@/core/application/authorization';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import { auth } from '@/iam/infrastructure/better-auth';
import type { PlatformRolePermissionCache } from '@/iam/infrastructure/platform-role-permission-cache';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';
import { AppLogger } from '@/logger';

const posTokenService = new PosTokenService();
const appUserTokenService = new AppUserTokenService();

/**
 * Resolves the base actor identity for every incoming HTTP request in priority order:
 * 1. `PosTokenService` (`POS_STAFF` shift token) — hydrates live PBAC permissions from
 *    Redis-backed `RolePermissionCache` (`StaffRole` + `StaffDirectPermission` ALLOW/DENY rules)
 *    plus `activeModules` from `BillingBrandEntitlementAdapter`.
 * 2. `AppUserTokenService` — resolves bearer token claims for mobile/app clients.
 * 3. Better Auth session cookie — maps `PLATFORM_ADMIN` -> `PLATFORM_STAFF` (hydrating dynamic
 *    `PlatformStaffRole` permissions via `PlatformRolePermissionCache`) and consumer users -> `CUSTOMER`.
 * 4. Fallback -> `ANONYMOUS` with empty permissions (`[]`).
 *
 * Note: `PLATFORM_STAFF` starts with `brandId: undefined` and `branchId: undefined`.
 * If the request carries an approved `X-Support-Ticket-Id`, downstream `supportElevationMiddleware`
 * validates the ticket and elevates `RequestContext` before route guards execute.
 */
async function resolveBaseActorContext(
  c: Context,
  requestId: string,
  roleCache: RolePermissionCache,
  platformRoleCache: PlatformRolePermissionCache,
  entitlements: BrandEntitlements,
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

    const brandEnt = await entitlements.getBrandEntitlements(posClaims.brandId);
    return {
      requestId,
      actorId: posClaims.staffId,
      actorSource: 'POS_STAFF',
      brandId: posClaims.brandId,
      branchId: posClaims.activeBranchId,
      roleId: posClaims.roleId,
      roleName: posClaims.roleName,
      activeModules: brandEnt.activeModules,
      permissions: resolveDefaultPermissionsForActor({
        actorSource: 'POS_STAFF',
        resolvedBrandPermissions: livePermissions,
      }),
    };
  }

  const appUserClaims = await appUserTokenService.verifyUserToken(c);
  if (appUserClaims) {
    const permissions =
      appUserClaims.actorSource === 'PLATFORM_STAFF'
        ? await platformRoleCache.getPermissionsForPlatformUser(appUserClaims.userId)
        : resolveDefaultPermissionsForActor({
            actorSource: appUserClaims.actorSource,
          });
    return {
      requestId,
      actorId: appUserClaims.userId,
      actorSource: appUserClaims.actorSource,
      permissions,
    };
  }

  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });
  if (session?.user) {
    const userWithRole = session.user as {
      role?: string;
    };
    const dbRole = (userWithRole.role as PlatformUserRole) ?? 'CUSTOMER';
    // Corporate-email PLATFORM_ADMIN maps to PLATFORM_STAFF; Mobile+OTP CUSTOMER maps to CUSTOMER
    const actorSource: ActorSource = dbRole === 'PLATFORM_ADMIN' ? 'PLATFORM_STAFF' : 'CUSTOMER';
    if (actorSource === 'PLATFORM_STAFF') {
      const platformPerms = await platformRoleCache.getPermissionsForPlatformUser(session.user.id);
      return {
        requestId,
        actorId: session.user.id,
        actorSource: 'PLATFORM_STAFF',
        permissions: platformPerms,
      };
    }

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
      const platformRoleCache: PlatformRolePermissionCache = root.get(
        'platformRolePermissionCache',
      );
      const entitlements: BrandEntitlements = root.get('iamBrandEntitlementPort');
      const context = await resolveBaseActorContext(
        c,
        requestId,
        roleCache,
        platformRoleCache,
        entitlements,
      );

      return root.createScope({
        request: context,
        log: new AppLogger(requestId),
      });
    },
  });
}
