import { type Permission, TENANT_PERMISSIONS } from '@foodapp/db';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import type { PosStaffSessionClaims, StaffAssignedBranchDto } from '@/iam/domain/auth-actor';

const POS_JWT_SECRET = process.env.BETTER_AUTH_SECRET ?? 'dev_pos_secret_change_in_prod';
const POS_COOKIE_NAME = 'pos_staff_token';
const SHIFT_TTL_SECONDS = 60 * 60 * 12;
const ALLOWED_PERMS = new Set<string>(TENANT_PERMISSIONS);

export interface AppUserJwtClaims {
  readonly userId: string;
  readonly actorSource: 'CUSTOMER' | 'PLATFORM_STAFF';
  readonly email: string;
  readonly name: string;
}

// Issues and verifies 12-hour POS staff shift JWTs bound to a single active branch
export class PosTokenService {
  async issueShiftSession(c: Context, claims: PosStaffSessionClaims): Promise<string> {
    const token = await sign(
      {
        staffId: claims.staffId,
        brandId: claims.brandId,
        brandHandle: claims.brandHandle,
        activeBranchId: claims.activeBranchId,
        activeBranchKey: claims.activeBranchKey,
        roleId: claims.roleId,
        roleName: claims.roleName,
        name: claims.name,
        email: claims.email,
        permissions: Array.from(claims.permissions),
        assignedBranches: Array.from(claims.assignedBranches),
        exp: Math.floor(Date.now() / 1000) + SHIFT_TTL_SECONDS,
      },
      POS_JWT_SECRET,
      'HS256',
    );

    setCookie(c, POS_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: SHIFT_TTL_SECONDS,
    });

    return token;
  }

  clearShiftSession(c: Context): void {
    deleteCookie(c, POS_COOKIE_NAME, {
      path: '/',
    });
  }

  /**
   * Verifies a POS staff shift JWT from either the `pos_staff_token` cookie or `Authorization: Bearer`.
   * Rejects `APP_USER` tokens and strips any non-tenant permissions (`ALLOWED_PERMS`) as defense-in-depth
   * before `auth-middleware` hydrates live Redis permissions via `RolePermissionCache`.
   */
  // Extracts shift JWT from HttpOnly cookie first, falling back to Bearer Authorization header
  async verifyRequestToken(c: Context): Promise<PosStaffSessionClaims | null> {
    const rawToken =
      getCookie(c, POS_COOKIE_NAME) ?? c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');

    if (!rawToken) {
      return null;
    }

    return this.verifyRawToken(rawToken);
  }

  /**
   * Verifies a raw POS staff shift JWT string.
   * Rejects `APP_USER` tokens and strips any non-tenant permissions (`ALLOWED_PERMS`) as defense-in-depth
   * before `auth-middleware` hydrates live Redis permissions via `RolePermissionCache`.
   */
  async verifyRawToken(rawToken: string): Promise<PosStaffSessionClaims | null> {
    if (!rawToken) {
      return null;
    }

    try {
      const payload = await verify(rawToken, POS_JWT_SECRET, 'HS256');
      if (payload.tokenKind === 'APP_USER' || !payload.staffId) {
        return null;
      }
      const rawPerms = Array.isArray(payload.permissions) ? payload.permissions : [];
      const permissions = rawPerms
        .map(String)
        .filter((perm): perm is Permission => ALLOWED_PERMS.has(perm));
      const assignedBranches = Array.isArray(payload.assignedBranches)
        ? (payload.assignedBranches as StaffAssignedBranchDto[])
        : [];

      return {
        staffId: String(payload.staffId),
        brandId: String(payload.brandId),
        brandHandle: String(payload.brandHandle ?? ''),
        activeBranchId: String(payload.activeBranchId ?? ''),
        activeBranchKey: String(payload.activeBranchKey ?? ''),
        roleId: String(payload.roleId ?? ''),
        roleName: String(payload.roleName ?? ''),
        name: String(payload.name),
        email: String(payload.email),
        permissions,
        assignedBranches,
      };
    } catch {
      return null;
    }
  }
}

// Issues and verifies Bearer JWTs for storefront CUSTOMER and PLATFORM_STAFF sessions
export class AppUserTokenService {
  async issueUserToken(claims: AppUserJwtClaims): Promise<string> {
    return await sign(
      {
        tokenKind: 'APP_USER',
        userId: claims.userId,
        actorSource: claims.actorSource,
        email: claims.email,
        name: claims.name,
        exp: Math.floor(Date.now() / 1000) + SHIFT_TTL_SECONDS * 14,
      },
      POS_JWT_SECRET,
      'HS256',
    );
  }

  async verifyUserToken(c: Context): Promise<AppUserJwtClaims | null> {
    const rawToken = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
    if (!rawToken) {
      return null;
    }

    try {
      const payload = await verify(rawToken, POS_JWT_SECRET, 'HS256');
      if (payload.tokenKind !== 'APP_USER' || !payload.userId) {
        return null;
      }
      const actorSource = payload.actorSource === 'PLATFORM_STAFF' ? 'PLATFORM_STAFF' : 'CUSTOMER';
      return {
        userId: String(payload.userId),
        actorSource,
        email: String(payload.email ?? ''),
        name: String(payload.name ?? ''),
      };
    } catch {
      return null;
    }
  }
}
