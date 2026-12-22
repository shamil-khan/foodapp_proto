import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

describe('UK Cross-Brand Dish Discovery, IP Geo & Customer Preferences', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('discovers online-serving UK dishes with skip/take pagination, location filters, #tags & branch lock', async () => {
    const page1 = await client.get<{
      items: Array<{
        id: string;
        branchId: string;
        city: string;
        ingredientTags: string[];
      }>;
      total: number;
      skip: number;
      take: number;
      hasMore: boolean;
    }>('/api/catalog/discovery/items?skip=0&take=5');
    expect(page1.status).toBe(200);
    expect(Array.isArray(page1.body.items)).toBe(true);
    expect(page1.body.total).toBeGreaterThan(0);

    const byCity = await client.get<{
      items: Array<{
        city: string;
      }>;
    }>('/api/catalog/discovery/items?city=Bristol&take=10');
    expect(byCity.status).toBe(200);
    expect(byCity.body.items.every((i) => i.city.toLowerCase().includes('bristol'))).toBe(true);

    const byBranch = await client.get<{
      items: Array<{
        branchId: string;
      }>;
    }>(`/api/catalog/discovery/items?branchId=${SEED_IDS.CLIFTON_BRANCH}&take=10`);
    expect(byBranch.status).toBe(200);
    expect(byBranch.body.items.length).toBeGreaterThan(0);
    expect(byBranch.body.items.every((i) => i.branchId === SEED_IDS.CLIFTON_BRANCH)).toBe(true);

    const byTag = await client.get<{
      items: Array<{
        ingredientTags: string[];
      }>;
    }>('/api/catalog/discovery/items?tag=cheese&take=10');
    expect(byTag.status).toBe(200);
    expect(
      byTag.body.items.every((i) => i.ingredientTags.some((t) => t.toLowerCase() === '#cheese')),
    ).toBe(true);
  });

  it('resolves approximate UK IP location with header override and UK default fallback', async () => {
    const fallbackRes = await client.get<{
      city: string;
      country: string;
      source: string;
    }>('/api/geo/ip');
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body.country).toBe('United Kingdom');
    expect(fallbackRes.body.source).toBe('DEFAULT_FALLBACK');

    const headerRes = await client.get<{
      city: string;
      postcodeSector: string;
      source: string;
    }>('/api/geo/ip', {
      headers: {
        'cf-ipcity': 'Manchester',
        'cf-ipcountry': 'GB',
      },
    });
    expect(headerRes.status).toBe(200);
    expect(headerRes.body.city).toBe('Manchester');
    expect(headerRes.body.postcodeSector).toBe('M1');
    expect(headerRes.body.source).toBe('IP_HEADER');
  });

  it('enforces 401 on unauthenticated customer preferences and persists addresses, searches, favorites & guest sync', async () => {
    expect((await client.get('/api/customer/preferences')).status).toBe(401);

    const loginRes = await client.post<{
      token: string;
    }>('/api/auth/customer/phone-login', {
      phoneNumber: '+447700900777',
      name: 'Discovery Customer',
    });
    expect(loginRes.status).toBe(200);
    const { token } = loginRes.body;

    const syncRes = await client.post(
      '/api/customer/sync-guest',
      {
        addresses: [
          {
            label: 'Home',
            recipientName: 'Discovery Customer',
            city: 'Bristol',
            county: 'Bristol',
            postcodeSector: 'BS8',
            streetAddress: '12 Clifton Down Road, Bristol BS8 4AA',
            isDefault: true,
          },
        ],
        savedSearches: [
          {
            searchType: 'TAG',
            queryText: '#cheese',
            city: 'Bristol',
            tag: '#cheese',
          },
        ],
        favorites: [
          {
            targetType: 'BRAND',
            targetId: SEED_IDS.PIZZA_HUT_BRAND,
            titleSnapshot: 'Pizza Hut UK',
            brandHandle: 'pizza-hut',
          },
          {
            targetType: 'DISH',
            targetId: SEED_IDS.MARGHERITA_ITEM,
            titleSnapshot: 'Margherita Pizza',
            brandHandle: 'pizza-hut',
            branchId: SEED_IDS.CLIFTON_BRANCH,
          },
        ],
      },
      {
        token,
      },
    );
    expect(syncRes.status).toBe(200);

    const createAddr = await client.post<{
      addressId: string;
    }>(
      '/api/customer/addresses',
      {
        label: 'Office',
        recipientName: 'Discovery Customer',
        city: 'London',
        county: 'Greater London',
        postcodeSector: 'E14',
        streetAddress: '25 Bank Street, Canary Wharf, London E14 5JP',
      },
      {
        token,
      },
    );
    expect(createAddr.status).toBe(201);
    const { addressId } = createAddr.body;

    const saveSearch = await client.post(
      '/api/customer/saved-searches',
      {
        searchType: 'DISH',
        queryText: 'Pepperoni',
        city: 'Bristol',
      },
      {
        token,
      },
    );
    expect(saveSearch.status).toBe(200);

    const toggleFav = await client.post<{
      favorited: boolean;
    }>(
      '/api/customer/favorites',
      {
        targetType: 'BRAND',
        targetId: SEED_IDS.PIZZA_HUT_BRAND,
        titleSnapshot: 'Pizza Hut UK',
        brandHandle: 'pizza-hut',
      },
      {
        token,
      },
    );
    expect(toggleFav.status).toBe(200);
    expect(toggleFav.body.favorited).toBe(false);

    const prefsRes = await client.get<{
      addresses: Array<{
        id: string;
      }>;
      savedSearches: unknown[];
      favorites: unknown[];
    }>('/api/customer/preferences', {
      token,
    });
    expect(prefsRes.status).toBe(200);
    expect(prefsRes.body.addresses.length).toBe(2);
    expect(prefsRes.body.savedSearches.length).toBe(2);
    expect(prefsRes.body.favorites.length).toBe(1);

    const delAddr = await client.delete(`/api/customer/addresses/${addressId}`, {
      token,
    });
    expect(delAddr.status).toBe(200);
  });

  it('registers a non-GBP brand (US / USD), filters discovery by countryCode, and exposes USD on storefront resolution', async () => {
    const usHandle = `nyc-smash-${Date.now()}`;
    const regRes = await client.post<{
      brandId: string;
      branchId: string;
      countryCode: string;
      currencyCode: string;
    }>('/api/brands/register', {
      brandName: 'NYC Smash Co',
      handle: usHandle,
      countryCode: 'US',
      currencyCode: 'USD',
      kitchenType: 'BRAND_BRANCH',
      branchName: 'Manhattan Flagship',
      city: 'New York',
      postcodeSector: '10001',
      streetAddress: '350 5th Ave, New York, NY 10118',
      contactPersonName: 'Alex',
      contactPersonPhone: '+12125550199',
      ownerName: 'Alex',
      ownerEmail: `alex-${Date.now()}@example.com`,
      ownerPassword: 'Password123!',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.countryCode).toBe('US');
    expect(regRes.body.currencyCode).toBe('USD');

    const usBrands = await client.get<{
      brands: Array<{
        handle: string;
        countryCode: string;
        currencyCode: string;
      }>;
    }>('/api/brands?countryCode=US');
    expect(usBrands.status).toBe(200);
    expect(
      usBrands.body.brands.some((b) => b.handle === usHandle && b.currencyCode === 'USD'),
    ).toBe(true);

    const resolveUsBrand = await client.get<{
      brand: {
        countryCode: string;
        currencyCode: string;
      };
    }>(`/api/brands/${usHandle}`);
    expect(resolveUsBrand.status).toBe(200);
    expect(resolveUsBrand.body.brand.countryCode).toBe('US');
    expect(resolveUsBrand.body.brand.currencyCode).toBe('USD');

    const usDishesRes = await client.get<{
      items: Array<{
        countryCode: string;
        currencyCode: string;
      }>;
    }>('/api/catalog/discovery/items?countryCode=US&take=10');
    expect(usDishesRes.status).toBe(200);
    expect(Array.isArray(usDishesRes.body.items)).toBe(true);
  });
});
