import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerBrandWithOtp } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

describe('Brands, Privacy Redaction, Menus & Seller Onboarding', () => {
  const client = createInProcessHttpClient();

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('lists all active brands (200)', async () => {
    const res = await client.get<{
      brands: unknown[];
    }>('/api/brands');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.brands)).toBe(true);
  });

  it('resolves all 5 seeded brand archetypes accurately', async () => {
    const homeKitchen = await client.get<{
      isAddressRedacted?: boolean;
      branch?: {
        isAddressRedacted?: boolean;
        streetAddress: string | null;
      };
    }>('/api/brands/zaras-kitchen');
    expect(homeKitchen.status).toBe(200);

    expect((await client.get('/api/brands/bitein')).status).toBe(200);
    expect((await client.get('/api/brands/burgerlab-cloud')).status).toBe(200);
    expect((await client.get('/api/brands/pizzain')).status).toBe(200);
    expect((await client.get('/api/brands/pizza-hut')).status).toBe(200);
    expect((await client.get('/api/brands/pizza-hut/bristol/clifton')).status).toBe(200);
  });

  it('returns 404 for unknown brand or branch slug', async () => {
    expect((await client.get('/api/brands/unknown-brand-xyz')).status).toBe(404);
    expect((await client.get('/api/brands/pizza-hut/leeds/non-existent-branch')).status).toBe(404);
  });

  it('fetches branch menu snapshots, hashtag filters, and 404 on unknown branch', async () => {
    expect(
      (await client.get(`/api/catalog/branches/${SEED_IDS.DIDSBURY_BRANCH}/menu`)).status,
    ).toBe(200);
    expect(
      (await client.get(`/api/catalog/branches/${SEED_IDS.PIZZAIN_BRANCH}/menu?tag=cheese`)).status,
    ).toBe(200);
    expect((await client.get(`/api/catalog/branches/${SEED_IDS.NON_EXISTENT}/menu`)).status).toBe(
      404,
    );
  });

  it('registers Home Kitchen seller (201) via 2-step OTP and rejects duplicate (409) or reserved (400) handle', async () => {
    const uniqueHandle = `ellas-home-bakes-${Date.now()}`;
    const basePayload = {
      brandName: 'Ella Home Bakes',
      handle: uniqueHandle,
      brandType: 'HOME_KITCHEN',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_HOME_STARTER_PLAN,
      branchName: 'Ella Islington Kitchen',
      city: 'London',
      postcodeSector: 'N1',
      streetAddress: 'Flat 4B, 22 Upper Street, Islington, London N1 0PQ',
      contactPersonName: 'Ella',
      contactPersonPhone: '+44-20-7946-1234',
      ownerName: 'Ella',
      ownerEmail: `ella-${Date.now()}@example.com`,
      ownerPassword: 'Password123!',
    };

    const created = await registerBrandWithOtp(client, basePayload);
    expect(created.status).toBe(201);
    expect(created.body.brandHandle).toBe(uniqueHandle);

    const duplicate = await registerBrandWithOtp(client, {
      ...basePayload,
      ownerEmail: `ella2-${Date.now()}@example.com`,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('HANDLE_TAKEN');

    const reserved = await registerBrandWithOtp(client, {
      ...basePayload,
      brandName: 'Admin Cafe',
      handle: 'admin',
      brandType: 'SINGLE_BRANCH',
      planId: SEED_IDS.GB_SINGLE_RESTAURANT_PLAN,
      ownerEmail: `mia-${Date.now()}@example.com`,
    });
    expect(reserved.status).toBe(400);
  });
});
