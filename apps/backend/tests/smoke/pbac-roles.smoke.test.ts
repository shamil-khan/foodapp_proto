import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff } from '../helpers/api-client';
import { createInProcessHttpClient } from '../helpers/test-harness';

interface RoleSummary {
  id: string;
  name: string;
  isSystemRole: boolean;
}

describe('PBAC Rights, Custom Roles & Privilege Guards', () => {
  const client = createInProcessHttpClient();
  const handle = `pbac-brand-${Date.now()}`;
  const ownerEmail = `owner@${handle}.example.com`;

  let primaryBranchId = '';
  let secondaryBranchId = '';
  let ownerToken = '';
  let sysRoleId = '';
  let ownerStaffId = '';
  let customRoleId = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    const reg = await client.post<{
      branchId: string;
      ownerStaffId: string;
    }>('/api/brands/register', {
      brandName: 'PBAC Test Brand',
      handle,
      countryCode: 'GB',
      currencyCode: 'GBP',
      kitchenType: 'BRAND_BRANCH',
      isMultiBranchEnterprise: true,
      branchName: 'Canary Wharf Branch',
      city: 'London',
      postcodeSector: 'E14',
      streetAddress: '10 Canada Square, Canary Wharf, London E14 5AB',
      contactPersonName: 'PBAC Owner',
      contactPersonPhone: '+44-20-7946-0001',
      ownerName: 'PBAC Owner',
      ownerEmail,
      ownerPassword: 'Password123!',
    });
    expect(reg.status).toBe(201);
    primaryBranchId = reg.body.branchId;
    ownerStaffId = reg.body.ownerStaffId;

    ownerToken = await loginPosStaff(client, {
      brandHandle: handle,
      email: ownerEmail,
      password: 'Password123!',
      branchId: primaryBranchId,
    });

    const secondBranch = await client.post<{
      branchId: string;
    }>(
      '/api/pos/brands/branches',
      {
        name: 'Piccadilly Branch',
        city: 'Manchester',
        kitchenType: 'BRAND_BRANCH',
        postcodeSector: 'M1',
        streetAddress: '20 Piccadilly Gardens, Manchester M1 1RG',
        contactPersonName: 'PBAC Branch Lead',
        contactPersonPhone: '+44-161-496-0002',
      },
      {
        token: ownerToken,
      },
    );
    expect(secondBranch.status).toBe(201);
    secondaryBranchId = secondBranch.body.branchId;

    const rolesRes = await client.get<{
      roles: RoleSummary[];
    }>('/api/pos/roles', {
      token: ownerToken,
    });
    const brandOwnerRoleId = rolesRes.body.roles.find((r) => r.name === 'BRAND_OWNER')?.id ?? '';
    const assignSecondary = await client.patch(
      `/api/pos/staff/${ownerStaffId}/branch-access`,
      {
        branchId: secondaryBranchId,
        roleId: brandOwnerRoleId,
      },
      {
        token: ownerToken,
      },
    );
    expect(assignSecondary.status).toBe(200);
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('lists 19 rights and predefined brand roles', async () => {
    const rights = await client.get<{
      rights: unknown[];
    }>('/api/pos/roles/rights', {
      token: ownerToken,
    });
    expect(rights.status).toBe(200);
    expect(rights.body.rights).toHaveLength(19);

    const roles = await client.get<{
      roles: RoleSummary[];
    }>('/api/pos/roles', {
      token: ownerToken,
    });
    expect(roles.status).toBe(200);
    sysRoleId = roles.body.roles.find((r) => r.isSystemRole)?.id ?? '';
    const ownerRoleId = roles.body.roles.find((r) => r.name === 'BRAND_OWNER')?.id ?? '';
    expect(sysRoleId).not.toBe('');
    expect(ownerRoleId).not.toBe('');
  });

  it('creates custom role, rejects duplicate (409), and updates permissions', async () => {
    const created = await client.post<{
      roleId: string;
    }>(
      '/api/pos/roles',
      {
        name: 'EVENING_FLOOR_LEAD',
        description: 'Evening cashier and floor order taking',
        permissions: [
          'orders:read',
          'orders:place',
          'orders:settle',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(created.status).toBe(201);
    customRoleId = created.body.roleId;

    const dup = await client.post<{
      code: string;
    }>(
      '/api/pos/roles',
      {
        name: 'EVENING_FLOOR_LEAD',
        permissions: [
          'orders:read',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('ROLE_EXISTS');

    const updated = await client.patch(
      `/api/pos/roles/${customRoleId}`,
      {
        permissions: [
          'orders:read',
          'orders:place',
          'orders:settle',
          'orders:discount:apply',
          'staff:manage',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(updated.status).toBe(200);
  });

  it('blocks editing or deleting predefined system roles (403 SYSTEM_ROLE_LOCKED)', async () => {
    const patchSys = await client.patch<{
      code: string;
    }>(
      `/api/pos/roles/${sysRoleId}`,
      {
        permissions: [
          'orders:read',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(patchSys.status).toBe(403);
    expect(patchSys.body.code).toBe('SYSTEM_ROLE_LOCKED');

    const delSys = await client.delete<{
      code: string;
    }>(`/api/pos/roles/${sysRoleId}`, {
      token: ownerToken,
    });
    expect(delSys.status).toBe(403);
    expect(delSys.body.code).toBe('SYSTEM_ROLE_LOCKED');
  });

  it('applies live Redis permission refresh and blocks privilege escalation (403)', async () => {
    const secondaryToken = await loginPosStaff(client, {
      brandHandle: handle,
      email: ownerEmail,
      password: 'Password123!',
      branchId: secondaryBranchId,
    });

    const assign = await client.patch(
      `/api/pos/staff/${ownerStaffId}/branch-access`,
      {
        branchId: secondaryBranchId,
        roleId: customRoleId,
        directPermissions: [
          'branch:status:manage',
        ],
      },
      {
        token: secondaryToken,
      },
    );
    expect(assign.status).toBe(200);

    const me = await client.get<{
      actor: {
        permissions: string[];
      };
    }>('/api/me', {
      token: secondaryToken,
    });
    expect(me.status).toBe(200);
    expect(me.body.actor.permissions).toHaveLength(6);

    const escalate = await client.post<{
      code: string;
    }>(
      '/api/pos/roles',
      {
        name: 'ESCALATED_ADMIN',
        permissions: [
          'pricing:policy:manage',
        ],
      },
      {
        token: secondaryToken,
      },
    );
    expect(escalate.status).toBe(403);
    expect(escalate.body.code).toBe('INSUFFICIENT_RIGHTS');
  });

  it('rejects deleting active role (409) and logs out cleanly', async () => {
    const delInUse = await client.delete<{
      code: string;
    }>(`/api/pos/roles/${customRoleId}`, {
      token: ownerToken,
    });
    expect(delInUse.status).toBe(409);
    expect(delInUse.body.code).toBe('ROLE_IN_USE');

    const logout = await client.post('/api/pos/auth/logout', undefined, {
      token: ownerToken,
    });
    expect(logout.status).toBe(200);
  });
});
