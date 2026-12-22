import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AuthorizationPolicy,
  resolveDefaultPermissionsForActor,
} from '@/core/application/authorization';
import { evaluateEffectivePermissions } from '@/iam/domain/permission-evaluator';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';
import { buildPlatformAdminContext, SEED_IDS } from '../helpers/test-fixtures';

const JWT_SECRET = process.env.BETTER_AUTH_SECRET ?? 'dev_pos_secret_change_in_prod';

function signTestHs256Jwt(payload: Record<string, unknown>, secret = JWT_SECRET): string {
  const header = Buffer.from(
    JSON.stringify({
      alg: 'HS256',
      typ: 'JWT',
    }),
  ).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

describe('iam.policy-evaluator — Role + Direct ALLOW/DENY Precedence & Actor Isolation', () => {
  it('allows direct ALLOW grants and enforces explicit DENY precedence over role permissions', () => {
    const now = new Date('2026-11-24T12:00:00.000Z');
    const effective = evaluateEffectivePermissions({
      rolePermissions: [
        'orders:read',
        'orders:place',
        'orders:settle',
        'orders:refund',
      ],
      directRules: [
        {
          permission: 'orders:discount:apply',
          effect: 'ALLOW',
          validFrom: '2026-11-24T10:00:00.000Z',
          expiresAt: '2026-11-24T18:00:00.000Z',
        },
        {
          permission: 'orders:refund',
          effect: 'DENY',
          validFrom: null,
          expiresAt: null,
        },
        {
          permission: 'orders:comp:waive',
          effect: 'ALLOW',
          validFrom: '2026-11-24T10:00:00.000Z',
          expiresAt: '2026-11-24T11:30:00.000Z',
        },
      ],
      now,
    });

    expect(effective).toContain('orders:read');
    expect(effective).toContain('orders:discount:apply');
    expect(effective).not.toContain('orders:refund');
    expect(effective).not.toContain('orders:comp:waive');
  });

  it('isolates PLATFORM_STAFF from customer and unapproved tenant operations', () => {
    const policy = new AuthorizationPolicy(buildPlatformAdminContext());

    expect(policy.hasPermission('platform:brands:manage')).toBe(true);
    expect(policy.hasPermission('storefront:orders:place')).toBe(false);
    expect(policy.hasPermission('orders:place')).toBe(false);
    expect(policy.assertBranchAccess(SEED_IDS.CLIFTON_BRANCH, 'branch:status:manage').ok).toBe(
      false,
    );
  });

  it('never leaks wildcard ALL_PERMISSIONS on ANONYMOUS defaults and strips non-tenant rights from POS tokens', async () => {
    const dbExports = await import('@foodapp/db');
    expect('ALL_PERMISSIONS' in dbExports).toBe(false);
    expect('SYSTEM_ACTORS' in dbExports).toBe(false);

    const anonymousDefaults = resolveDefaultPermissionsForActor({
      actorSource: 'ANONYMOUS',
    });
    expect(anonymousDefaults).toEqual([]);

    const forgedJwt = signTestHs256Jwt({
      staffId: SEED_IDS.TOM_STAFF,
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      brandHandle: 'pizza-hut',
      activeBranchId: SEED_IDS.CLIFTON_BRANCH,
      activeBranchKey: 'clifton',
      roleId: 'role-1',
      roleName: 'OWNER',
      name: 'Tom',
      email: 'tom@pizza-hut.com',
      permissions: [
        'orders:read',
        'platform:brands:manage',
        'storefront:orders:place',
        '*',
      ],
      assignedBranches: [
        {
          branchId: SEED_IDS.CLIFTON_BRANCH,
          branchName: 'Clifton',
          branchKey: 'clifton',
          city: 'Bristol',
          cityKey: 'bristol',
          roleId: 'role-1',
          roleName: 'OWNER',
          isPrimary: true,
        },
      ],
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const svc = new PosTokenService();
    const claims = await svc.verifyRawToken(forgedJwt);

    expect(claims).not.toBeNull();
    expect(claims?.staffId).toBe(SEED_IDS.TOM_STAFF);
    expect(claims?.brandId).toBe(SEED_IDS.PIZZA_HUT_BRAND);
    expect(claims?.assignedBranches).toHaveLength(1);
    expect(claims?.permissions).toEqual([
      'orders:read',
    ]);
    expect(claims?.permissions).not.toContain('platform:brands:manage');
    expect(claims?.permissions).not.toContain('storefront:orders:place');
  });

  it('rejects empty, expired, tampered, and APP_USER tokens in PosTokenService.verifyRawToken', async () => {
    const posSvc = new PosTokenService();
    const appUserSvc = new AppUserTokenService();

    expect(await posSvc.verifyRawToken('')).toBeNull();
    expect(await posSvc.verifyRawToken('malformed.token.value')).toBeNull();

    const expiredJwt = signTestHs256Jwt({
      staffId: SEED_IDS.TOM_STAFF,
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      permissions: [
        'orders:read',
      ],
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    expect(await posSvc.verifyRawToken(expiredJwt)).toBeNull();

    const wrongSecretJwt = signTestHs256Jwt(
      {
        staffId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        permissions: [
          'orders:read',
        ],
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
      'wrong-secret-key',
    );
    expect(await posSvc.verifyRawToken(wrongSecretJwt)).toBeNull();

    const customerJwt = await appUserSvc.issueUserToken({
      userId: SEED_IDS.CUSTOMER_ALICE,
      actorSource: 'CUSTOMER',
      email: 'alice@example.com',
      name: 'Alice',
    });
    expect(await posSvc.verifyRawToken(customerJwt)).toBeNull();
  });
});
