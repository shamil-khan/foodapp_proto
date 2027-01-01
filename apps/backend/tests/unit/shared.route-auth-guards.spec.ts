import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@/container';
import { AuthorizationPolicy } from '@/core/application/authorization';
import { type AccessGuardPolicy, AuthPolicy } from '@/core/services/auth-guards';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';
import {
  buildCustomerContext,
  buildPlatformAdminContext,
  buildPosStaffContext,
  buildRequestContext,
  SEED_IDS,
} from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

const client = createInProcessHttpClient();
const posTokenService = new PosTokenService();
const appUserTokenService = new AppUserTokenService();

function dispatchRequest(
  clientInstance: ReturnType<typeof createInProcessHttpClient>,
  method: HttpMethod,
  path: string,
) {
  const handlers: Record<HttpMethod, (target: string) => ReturnType<typeof clientInstance.get>> = {
    GET: (target) => clientInstance.get(target),
    POST: (target) => clientInstance.post(target),
    PATCH: (target) => clientInstance.patch(target),
    PUT: (target) => clientInstance.put(target),
    DELETE: (target) => clientInstance.delete(target),
  };
  return handlers[method](path);
}

function evalPolicy(policy: AccessGuardPolicy, request: RequestContext) {
  return policy.evaluate({
    request,
    authz: new AuthorizationPolicy(request),
    httpContext: {} as never,
  });
}

describe('shared.route-auth-guards — Fail-Fast 401 & Four-Actor 403 Isolation', () => {
  it('returns 401 Unauthorized on all protected POS, Support, Brand, Catalog, Billing, Loyalty & Order routes when ANONYMOUS', async () => {
    const sampleId = crypto.randomUUID();
    const protectedRequests: Array<
      [
        HttpMethod,
        string,
      ]
    > = [
      [
        'GET',
        '/api/me',
      ],
      [
        'GET',
        '/api/pos/roles',
      ],
      [
        'POST',
        '/api/pos/roles',
      ],
      [
        'PATCH',
        `/api/pos/roles/${sampleId}`,
      ],
      [
        'DELETE',
        `/api/pos/roles/${sampleId}`,
      ],
      [
        'PATCH',
        `/api/pos/staff/${sampleId}/branch-access`,
      ],
      [
        'POST',
        '/api/pos/auth/switch-branch',
      ],
      [
        'GET',
        '/api/pos/support-tickets',
      ],
      [
        'POST',
        '/api/pos/support-tickets',
      ],
      [
        'PATCH',
        `/api/pos/brands/branches/${sampleId}/status`,
      ],
      [
        'PUT',
        '/api/pos/catalog/pricing-policy',
      ],
      [
        'GET',
        '/api/orders/me',
      ],
      [
        'GET',
        `/api/orders/${sampleId}`,
      ],
      [
        'POST',
        '/api/orders/checkout',
      ],
      [
        'GET',
        '/api/pos/orders',
      ],
      [
        'POST',
        '/api/pos/orders',
      ],
      [
        'POST',
        '/api/pos/orders/sync',
      ],
      [
        'GET',
        '/api/billing/merchant',
      ],
      [
        'POST',
        `/api/billing/merchants/${sampleId}/settle`,
      ],
      [
        'POST',
        '/api/billing/refunds',
      ],
      [
        'GET',
        '/api/loyalty/me',
      ],
      [
        'PATCH',
        '/api/loyalty/governance',
      ],
    ];

    for (const [method, path] of protectedRequests) {
      const res = await dispatchRequest(client, method, path);
      expect(res.status, `${method} ${path} should return 401 when unauthenticated`).toBe(401);
    }
  });

  it('blocks POS_STAFF and PLATFORM_STAFF from placing customer orders or creating support tickets unilaterally (403)', async () => {
    const branchId = SEED_IDS.CLIFTON_BRANCH;
    const posToken = await posTokenService.issueShiftSession(
      {
        header: () => undefined,
      } as never,
      {
        staffId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        brandHandle: 'test-brand',
        activeBranchId: branchId,
        activeBranchKey: 'main-branch',
        roleId: crypto.randomUUID(),
        roleName: 'OWNER',
        name: 'Test Owner',
        email: 'owner@test-brand.local',
        permissions: [
          'orders:order:place',
          'orders:order:read',
        ],
        assignedBranches: [],
      },
    );

    const posCheckoutRes = await client.post(
      '/api/orders/checkout',
      {
        branchId,
      },
      {
        token: posToken,
      },
    );
    expect(posCheckoutRes.status).toBe(403);

    const adminToken = await appUserTokenService.issueUserToken({
      userId: SEED_IDS.PLATFORM_ADMIN,
      actorSource: 'PLATFORM_STAFF',
      email: 'admin@platform.local',
      name: 'Platform Admin',
    });

    const adminBranchWithoutTicket = await client.patch(
      `/api/pos/brands/branches/${branchId}/status`,
      {
        status: 'BUSY_PAUSED',
      },
      {
        token: adminToken,
      },
    );
    expect(adminBranchWithoutTicket.status).toBe(403);
  });

  it('evaluates AuthPolicy actor guards, boolean combinators (.and / .or), and elevated tenant scope rules', async () => {
    const anon = buildRequestContext();
    const customer = buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
      permissions: [
        'storefront:order:read',
      ],
    });
    const cashier = buildPosStaffContext({
      roleName: 'CASHIER',
      permissions: [
        'orders:order:read',
      ],
    });
    const unElevatedAdmin = buildPlatformAdminContext(SEED_IDS.PLATFORM_ADMIN, {
      permissions: [
        'platform:support:branch-override',
      ],
    });
    const elevatedAdmin = buildPlatformAdminContext(SEED_IDS.PLATFORM_ADMIN, {
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      permissions: [
        'platform:support:branch-override',
      ],
    });

    expect(await evalPolicy(AuthPolicy.customer(), anon)).toMatchObject({
      allowed: false,
      status: 401,
    });
    expect(await evalPolicy(AuthPolicy.customer(), cashier)).toMatchObject({
      allowed: false,
      status: 403,
    });
    expect(await evalPolicy(AuthPolicy.customer(), customer)).toEqual({
      allowed: true,
    });

    const adminOrOwnerPolicy = AuthPolicy.platformStaff()
      .and(AuthPolicy.permission('platform:support:branch-override'))
      .or(
        AuthPolicy.posStaff([
          'OWNER',
        ]),
      );

    expect(await evalPolicy(AuthPolicy.platformStaff(), anon)).toMatchObject({
      allowed: false,
      status: 401,
    });
    expect(await evalPolicy(AuthPolicy.platformStaff(), customer)).toMatchObject({
      allowed: false,
      status: 403,
    });
    expect(await evalPolicy(adminOrOwnerPolicy, cashier)).toMatchObject({
      allowed: false,
      status: 403,
    });
    expect(await evalPolicy(adminOrOwnerPolicy, unElevatedAdmin)).toEqual({
      allowed: true,
    });

    const branchStatusPolicy = AuthPolicy.brandOrElevatedPermission(
      'platform:support:branch-override',
      'brand:branch:update',
    );
    expect(await evalPolicy(branchStatusPolicy, anon)).toMatchObject({
      allowed: false,
      status: 401,
    });
    expect(await evalPolicy(branchStatusPolicy, unElevatedAdmin)).toMatchObject({
      allowed: false,
      status: 403,
      code: 'ELEVATED_TENANT_SCOPE_REQUIRED',
    });
    expect(await evalPolicy(branchStatusPolicy, elevatedAdmin)).toEqual({
      allowed: true,
    });
    expect(await evalPolicy(branchStatusPolicy, cashier)).toMatchObject({
      allowed: false,
      status: 403,
    });

    const teamPosGuard = AuthPolicy.moduleEnabled('TEAM_POS');
    expect(await evalPolicy(teamPosGuard, anon)).toMatchObject({
      allowed: false,
      status: 401,
    });
    expect(await evalPolicy(teamPosGuard, customer)).toMatchObject({
      allowed: false,
      status: 403,
    });
    const homeChefNoTeam = buildPosStaffContext({
      activeModules: [
        'ORDERS_ONLINE',
        'CATALOG',
        'BRAND_CORE',
        'HOME_PICKUP',
        'LEDGER',
      ],
    });
    expect(await evalPolicy(teamPosGuard, homeChefNoTeam)).toMatchObject({
      allowed: false,
      status: 403,
      code: 'MODULE_NOT_ENABLED',
    });
    const homeChefWithTeamAddon = {
      ...buildPosStaffContext(),
      activeModules: [
        'ORDERS_ONLINE',
        'CATALOG',
        'BRAND_CORE',
        'HOME_PICKUP',
        'LEDGER',
        'TEAM_POS',
      ] as const,
    };
    expect(await evalPolicy(teamPosGuard, homeChefWithTeamAddon)).toEqual({
      allowed: true,
    });
    expect(await evalPolicy(teamPosGuard, unElevatedAdmin)).toEqual({
      allowed: true,
    });
  });
});
