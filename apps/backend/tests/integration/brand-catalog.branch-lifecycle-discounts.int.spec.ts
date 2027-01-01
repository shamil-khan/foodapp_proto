import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff, registerBrandWithOtp } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('brand-catalog.branch-lifecycle-discounts — Branch Relocate/Deactivate, Recovery Key Rotation & Discount Presets', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('exercises brand settings, recovery key rotation, branch relocate/deactivate, pricing policy read & discount preset CRUD', async () => {
    const suffix = randomUUID().slice(0, 8);
    const handle = `lifecycle-${suffix}`;
    const ownerEmail = `owner-${suffix}@example.com`;
    const ownerPassword = 'Password123!';

    const reg = await registerBrandWithOtp(client, {
      brandName: `Lifecycle Kitchen ${suffix}`,
      handle,
      brandType: 'MULTI_BRANCH',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_MULTI_STANDARD_PLAN,
      enableCustomerDiscounts: false,
      branchName: 'HQ Flagship',
      city: 'London',
      postcodeSector: 'EC1',
      streetAddress: '10 Charterhouse Square, London EC1M 6EH',
      contactPersonName: 'Lifecycle Owner',
      contactPersonPhone: '+44-20-7946-0511',
      ownerName: 'Lifecycle Owner',
      ownerEmail,
      ownerPassword,
    });
    expect(reg.status).toBe(201);

    const ownerToken = await loginPosStaff(client, {
      brandHandle: handle,
      identifier: ownerEmail,
      password: ownerPassword,
      branchId: reg.body.branchId,
    });

    // 1. Toggle brand enableCustomerDiscounts -> true
    const brandSettingsRes = await client.patch<{
      success: boolean;
    }>(
      '/api/pos/brands/settings',
      {
        enableCustomerDiscounts: true,
      },
      {
        token: ownerToken,
      },
    );
    expect(brandSettingsRes.status).toBe(200);
    expect(brandSettingsRes.body.success).toBe(true);

    // 2. Rotate offline recovery keypair
    const rotateRes = await client.post<{
      recoveryKeyVersion: number;
      recoveryPublicKey: string;
    }>(
      '/api/pos/brands/recovery-key/rotate',
      {
        auditReason: 'Scheduled annual RSA recovery key rotation',
      },
      {
        token: ownerToken,
      },
    );
    expect(rotateRes.status).toBe(200);
    expect(rotateRes.body.recoveryKeyVersion).toBe(2);

    // 3. Create a secondary branch, relocate it, and deactivate it
    const createBr = await client.post<{
      branchId: string;
    }>(
      '/api/pos/brands/branches',
      {
        name: `Secondary Branch ${suffix}`,
        city: 'Manchester',
        postcodeSector: 'M1',
        streetAddress: '45 Deansgate, Manchester M3 2AY',
        contactPersonName: 'Branch Mgr',
        contactPersonPhone: '+44-161-496-0522',
      },
      {
        token: ownerToken,
      },
    );
    expect(createBr.status).toBe(201);
    const secondBranchId = createBr.body.branchId;
    const rolesRes = await client.get<{
      roles: Array<{
        id: string;
        name: string;
      }>;
    }>('/api/pos/roles', {
      token: ownerToken,
    });
    const mgrRoleId = rolesRes.body.roles.find((r) => r.name === 'BRANCH_MANAGER')?.id ?? '';
    const mgrEmail = `mgr-${suffix}@example.com`;
    const createMgr = await client.post<{
      staffId: string;
    }>(
      '/api/pos/staff',
      {
        fullName: 'Branch Manager',
        username: `mgr.${suffix}`,
        email: mgrEmail,
        password: ownerPassword,
        branchId: secondBranchId,
        roleId: mgrRoleId,
        primaryPhone: '+44-161-496-0522',
        primaryAddress: '45 Deansgate, Manchester M3 2AY',
        idProofName1: 'Passport Copy',
        idProofValue1: '/uploads/staff/passport-demo.pdf',
      },
      {
        token: ownerToken,
      },
    );
    expect(createMgr.status).toBe(201);
    const grantBranchPerms = await client.patch(
      `/api/pos/staff/${createMgr.body.staffId}/branch-access`,
      {
        branchId: secondBranchId,
        roleId: mgrRoleId,
        directRules: [
          {
            permission: 'brand:branch:relocate',
            effect: 'ALLOW',
          },
          {
            permission: 'brand:branch:deactivate',
            effect: 'ALLOW',
          },
        ],
        consentAcknowledged: true,
        auditReason: 'Granted relocate and deactivate permissions for branch lifecycle ops',
      },
      {
        token: ownerToken,
      },
    );
    expect(grantBranchPerms.status).toBe(200);

    const secondBranchToken = await loginPosStaff(client, {
      brandHandle: handle,
      identifier: mgrEmail,
      password: ownerPassword,
      branchId: secondBranchId,
    });

    const relocateRes = await client.patch<{
      branchId: string;
    }>(
      `/api/pos/brands/branches/${secondBranchId}/relocate`,
      {
        city: 'Manchester',
        postcodeSector: 'M2',
        streetAddress: '88 King Street, Manchester M2 4WQ',
        auditReason: 'Moved to larger high-street kitchen unit',
      },
      {
        token: secondBranchToken,
      },
    );
    expect(relocateRes.status).toBe(200);

    const deactivateRes = await client.post<{
      branchId: string;
    }>(
      `/api/pos/brands/branches/${secondBranchId}/deactivate`,
      {
        auditReason: 'Consolidated operations into central hub',
      },
      {
        token: secondBranchToken,
      },
    );
    expect(deactivateRes.status).toBe(200);

    // 4. Inspect effective pricing policy
    const policyRes = await client.get<{
      menuPricingMode: string;
    }>('/api/pos/catalog/pricing-policy', {
      token: ownerToken,
    });
    expect(policyRes.status).toBe(200);

    // 5. CRUD quick POS floor discount presets
    const createPreset = await client.post<{
      presetId: string;
    }>(
      '/api/pos/catalog/discount-presets',
      {
        label: 'VIP 20% Off',
        discountType: 'PERCENTAGE',
        discountValue: '20.00',
        sortOrder: 10,
      },
      {
        token: ownerToken,
      },
    );
    expect(createPreset.status).toBe(201);

    const listPresets = await client.get<{
      enableCustomerDiscounts: boolean;
      presets: Array<{
        id: string;
        label: string;
      }>;
    }>('/api/pos/catalog/discount-presets', {
      token: ownerToken,
    });
    expect(listPresets.status).toBe(200);
    expect(listPresets.body.enableCustomerDiscounts).toBe(true);
    expect(listPresets.body.presets.some((p) => p.id === createPreset.body.presetId)).toBe(true);

    const patchPreset = await client.patch(
      `/api/pos/catalog/discount-presets/${createPreset.body.presetId}`,
      {
        label: 'VIP 25% Off',
        discountValue: '25.00',
        isActive: true,
      },
      {
        token: ownerToken,
      },
    );
    expect(patchPreset.status).toBe(200);

    const delPreset = await client.delete(
      `/api/pos/catalog/discount-presets/${createPreset.body.presetId}`,
      {
        token: ownerToken,
      },
    );
    expect(delPreset.status).toBe(200);
  });
});
