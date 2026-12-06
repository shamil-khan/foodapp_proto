import * as crypto from 'node:crypto';
import { ANONYMOUS_ACTOR_ID } from '@foodapp/db';
import { describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import type { RequestContext } from '@/container';
import { AuthorizationPolicy } from '@/core/application/authorization';
import { type AccessGuardPolicy, AuthPolicy } from '@/core/services/auth-guards';
import { AppUserTokenService, PosTokenService } from '@/iam/infrastructure/pos-token-service';

const app = createApp({
  enableRuntimeMiddleware: true,
});

const posTokenService = new PosTokenService();
const appUserTokenService = new AppUserTokenService();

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
        string,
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
      const res = await app.request(path, {
        method,
      });
      expect(res.status, `${method} ${path} should return 401 when unauthenticated`).toBe(401);
    }
  });

  it('blocks POS_STAFF and PLATFORM_STAFF from placing customer orders or creating support tickets unilaterally (403)', async () => {
    const branchId = crypto.randomUUID();
    const posToken = await posTokenService.issueShiftSession(
      {
        header: () => undefined,
      } as never,
      {
        staffId: crypto.randomUUID(),
        brandId: crypto.randomUUID(),
        brandHandle: 'test-brand',
        activeBranchId: branchId,
        activeBranchKey: 'main-branch',
        roleId: crypto.randomUUID(),
        roleName: 'OWNER',
        name: 'Test Owner',
        email: 'owner@test-brand.local',
        permissions: [
          'orders:place',
          'orders:read',
        ],
        assignedBranches: [],
      },
    );

    const posCheckoutRes = await app.request('/api/orders/checkout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${posToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        branchId,
      }),
    });
    expect(posCheckoutRes.status).toBe(403);

    const adminToken = await appUserTokenService.issueUserToken({
      userId: crypto.randomUUID(),
      actorSource: 'PLATFORM_STAFF',
      email: 'admin@platform.local',
      name: 'Platform Admin',
    });

    const adminBranchWithoutTicket = await app.request(
      `/api/pos/brands/branches/${branchId}/status`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: 'BUSY_PAUSED',
        }),
      },
    );
    expect(adminBranchWithoutTicket.status).toBe(403);
  });

  it('evaluates AuthPolicy actor guards, boolean combinators (.and / .or), and elevated tenant scope rules', async () => {
    const brandId = crypto.randomUUID();
    const branchId = crypto.randomUUID();

    const anon: RequestContext = {
      requestId: crypto.randomUUID(),
      actorId: ANONYMOUS_ACTOR_ID,
      actorSource: 'ANONYMOUS',
      permissions: [],
    };
    const customer: RequestContext = {
      requestId: crypto.randomUUID(),
      actorId: crypto.randomUUID(),
      actorSource: 'CUSTOMER',
      permissions: [
        'storefront:orders:read',
      ],
    };
    const cashier: RequestContext = {
      requestId: crypto.randomUUID(),
      actorId: crypto.randomUUID(),
      actorSource: 'POS_STAFF',
      brandId,
      branchId,
      roleName: 'CASHIER',
      permissions: [
        'orders:read',
      ],
    };
    const unElevatedAdmin: RequestContext = {
      requestId: crypto.randomUUID(),
      actorId: crypto.randomUUID(),
      actorSource: 'PLATFORM_STAFF',
      permissions: [
        'platform:support:branch-override',
      ],
    };
    const elevatedAdmin: RequestContext = {
      ...unElevatedAdmin,
      requestId: crypto.randomUUID(),
      brandId,
    };

    // Customer actor policy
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

    // Platform & POS role policies + .and() / .or() combinators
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

    // Dual-mode tenantOrElevatedPermission policy
    const branchStatusPolicy = AuthPolicy.tenantOrElevatedPermission(
      'platform:support:branch-override',
      'branch:status:manage',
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
  });
});
