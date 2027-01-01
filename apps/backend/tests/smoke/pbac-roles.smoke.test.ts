import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff, registerBrandWithOtp } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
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
  let leadStaffId = '';
  let customRoleId = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
    const reg = await registerBrandWithOtp(client, {
      brandName: 'PBAC Test Brand',
      handle,
      brandType: 'MULTI_BRANCH',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_MULTI_STANDARD_PLAN,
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
    const cashierRoleId = rolesRes.body.roles.find((r) => r.name === 'CASHIER')?.id ?? '';

    const selfAssignBlocked = await client.patch(
      `/api/pos/staff/${ownerStaffId}/branch-access`,
      {
        branchId: secondaryBranchId,
        roleId: brandOwnerRoleId,
      },
      {
        token: ownerToken,
      },
    );
    expect(selfAssignBlocked.status).toBe(403);

    const createLead = await client.post(
      '/api/pos/staff',
      {
        fullName: 'Piccadilly Lead',
        preferredName: 'Lead',
        username: 'piccadilly.lead',
        password: 'Password123!',
        branchId: secondaryBranchId,
        roleId: cashierRoleId,
        primaryPhone: '+44-161-496-0111',
        whatsappNumber: '+44-161-496-0111',
        primaryAddress: '20 Piccadilly Gardens, Manchester',
        idProofName1: 'Passport Copy',
        idProofValue1: '/uploads/staff/passport-demo.pdf',
      },
      {
        token: ownerToken,
      },
    );
    expect(createLead.status).toBe(201);
    leadStaffId = String((createLead.body as Record<string, unknown>).staffId ?? '');
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('lists 43 delegable permissions and predefined brand roles', async () => {
    const permsRes = await client.get<{
      permissions: unknown[];
      riskPolicies: Array<{
        code: string;
        requiresConsent: boolean;
      }>;
    }>('/api/pos/roles/permissions', {
      token: ownerToken,
    });
    expect(permsRes.status).toBe(200);
    expect(permsRes.body.permissions).toHaveLength(43);
    expect(permsRes.body.riskPolicies.map((r) => r.code)).toEqual([
      'STANDARD',
      'OPERATIONAL',
      'FINANCIAL',
      'ADMINISTRATIVE',
    ]);
    expect(permsRes.body.riskPolicies.filter((r) => r.requiresConsent).map((r) => r.code)).toEqual([
      'FINANCIAL',
      'ADMINISTRATIVE',
    ]);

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
          'orders:order:read',
          'orders:order:place',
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
          'orders:order:read',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('ROLE_EXISTS');

    const missingConsent = await client.patch<{
      code: string;
    }>(
      `/api/pos/roles/${customRoleId}`,
      {
        permissions: [
          'orders:order:read',
          'orders:order:place',
          'orders:order:settle',
          'orders:refund:create',
          'staff:member:update',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(missingConsent.status).toBe(400);
    expect(missingConsent.body.code).toBe('RISK_CONSENT_REQUIRED');

    const updated = await client.patch(
      `/api/pos/roles/${customRoleId}`,
      {
        permissions: [
          'orders:order:read',
          'orders:order:place',
          'orders:order:settle',
          'orders:refund:create',
          'staff:member:update',
        ],
        consentAcknowledged: true,
        auditReason: 'Promoted evening floor lead to manage shift rosters',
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
          'orders:order:read',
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

  it('updates staff profile/docs, applies live Redis permission refresh on target staff, and blocks privilege escalation (403)', async () => {
    const patchProfile = await client.patch(
      `/api/pos/staff/${leadStaffId}`,
      {
        primaryPhone: '+44-161-496-0999',
        secondaryPhone: '+44-161-496-0888',
        idProofName2: 'UK NI Number',
        idProofValue2: 'QQ 12 34 56 C',
      },
      {
        token: ownerToken,
      },
    );
    expect(patchProfile.status).toBe(200);

    const listStaffRes = await client.get<{
      staff: Array<{
        id: string;
        profile: {
          fullName: string;
          preferredName: string | null;
          primaryPhone: string | null;
          secondaryPhone: string | null;
        };
        idProofs: Array<{
          name: string | null;
          value: string | null;
        }>;
      }>;
    }>('/api/pos/staff', {
      token: ownerToken,
    });
    expect(listStaffRes.status).toBe(200);
    const updatedLead = listStaffRes.body.staff.find((s) => s.id === leadStaffId);
    expect(updatedLead?.profile.fullName).toBe('Piccadilly Lead');
    expect(updatedLead?.profile.preferredName).toBe('Lead');
    expect(updatedLead?.profile.primaryPhone).toBe('+44-161-496-0999');
    expect(updatedLead?.profile.secondaryPhone).toBe('+44-161-496-0888');
    expect(updatedLead?.idProofs[0]).toEqual({
      name: 'Passport Copy',
      value: '/uploads/staff/passport-demo.pdf',
    });
    expect(updatedLead?.idProofs[1]).toEqual({
      name: 'UK NI Number',
      value: 'QQ 12 34 56 C',
    });

    const secondaryToken = await loginPosStaff(client, {
      brandHandle: handle,
      identifier: 'piccadilly.lead',
      password: 'Password123!',
      branchId: secondaryBranchId,
    });

    const assign = await client.patch(
      `/api/pos/staff/${leadStaffId}/branch-access`,
      {
        branchId: secondaryBranchId,
        roleId: customRoleId,
        directPermissions: [
          'brand:branch:update',
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(assign.status).toBe(200);

    const me = await client.get('/api/me', {
      token: secondaryToken,
    });
    expect(me.status).toBe(200);
    const actorObj = (me.body as Record<string, unknown>).actor as Record<string, unknown>;
    expect(Array.isArray(actorObj.permissions) ? actorObj.permissions : []).toHaveLength(6);

    const escalate = await client.post(
      '/api/pos/roles',
      {
        name: 'ESCALATED_ADMIN',
        permissions: [
          'catalog:policy:update',
        ],
      },
      {
        token: secondaryToken,
      },
    );
    expect(escalate.status).toBe(403);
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
