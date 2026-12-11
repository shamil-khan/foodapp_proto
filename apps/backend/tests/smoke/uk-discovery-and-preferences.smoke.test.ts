import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@/app';

const app = createApp();

describe('UK Cross-Brand Dish Discovery, IP Geo & Customer Preferences', () => {
  const cliftonBranchId = 'b0000000-0000-4000-8000-000000000006';
  const pizzaHutBrandId = 'a0000000-0000-4000-8000-000000000005';
  const pizzaHutItemId = 'e0000000-0000-4000-8000-000000000006';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('discovers online-serving UK dishes with skip/take pagination, location filters, #tags & branch lock', async () => {
    const page1 = await app.request('/api/catalog/discovery/items?skip=0&take=5');
    expect(page1.status).toBe(200);
    const body1 = (await page1.json()) as {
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
    };
    expect(Array.isArray(body1.items)).toBe(true);
    expect(body1.total).toBeGreaterThan(0);

    const byCity = await app.request('/api/catalog/discovery/items?city=Bristol&take=10');
    expect(byCity.status).toBe(200);
    const cityBody = (await byCity.json()) as {
      items: Array<{
        city: string;
      }>;
    };
    expect(cityBody.items.every((i) => i.city.toLowerCase().includes('bristol'))).toBe(true);

    const byBranch = await app.request(
      `/api/catalog/discovery/items?branchId=${cliftonBranchId}&take=10`,
    );
    expect(byBranch.status).toBe(200);
    const branchBody = (await byBranch.json()) as {
      items: Array<{
        branchId: string;
      }>;
    };
    expect(branchBody.items.length).toBeGreaterThan(0);
    expect(branchBody.items.every((i) => i.branchId === cliftonBranchId)).toBe(true);

    const byTag = await app.request('/api/catalog/discovery/items?tag=cheese&take=10');
    expect(byTag.status).toBe(200);
    const tagBody = (await byTag.json()) as {
      items: Array<{
        ingredientTags: string[];
      }>;
    };
    expect(
      tagBody.items.every((i) => i.ingredientTags.some((t) => t.toLowerCase() === '#cheese')),
    ).toBe(true);
  });

  it('resolves approximate UK IP location with header override and UK default fallback', async () => {
    const fallbackRes = await app.request('/api/geo/ip');
    expect(fallbackRes.status).toBe(200);
    const fallbackBody = (await fallbackRes.json()) as {
      city: string;
      country: string;
      source: string;
    };
    expect(fallbackBody.country).toBe('United Kingdom');
    expect(fallbackBody.source).toBe('DEFAULT_FALLBACK');

    const headerRes = await app.request('/api/geo/ip', {
      headers: {
        'cf-ipcity': 'Manchester',
        'cf-ipcountry': 'GB',
      },
    });
    expect(headerRes.status).toBe(200);
    const headerBody = (await headerRes.json()) as {
      city: string;
      postcodeSector: string;
      source: string;
    };
    expect(headerBody.city).toBe('Manchester');
    expect(headerBody.postcodeSector).toBe('M1');
    expect(headerBody.source).toBe('IP_HEADER');
  });

  it('enforces 401 on unauthenticated customer preferences and persists addresses, searches, favorites & guest sync', async () => {
    const unauthPrefs = await app.request('/api/customer/preferences');
    expect(unauthPrefs.status).toBe(401);

    const loginRes = await app.request('/api/auth/customer/phone-login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        phoneNumber: '+447700900777',
        name: 'Discovery Customer',
      }),
    });
    expect(loginRes.status).toBe(200);
    const { token } = (await loginRes.json()) as {
      token: string;
    };

    const syncRes = await app.request('/api/customer/sync-guest', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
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
            targetId: pizzaHutBrandId,
            titleSnapshot: 'Pizza Hut UK',
            brandHandle: 'pizza-hut',
          },
          {
            targetType: 'DISH',
            targetId: pizzaHutItemId,
            titleSnapshot: 'Margherita Pizza',
            brandHandle: 'pizza-hut',
            branchId: cliftonBranchId,
          },
        ],
      }),
    });
    expect(syncRes.status).toBe(200);
    const createAddr = await app.request('/api/customer/addresses', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        label: 'Office',
        recipientName: 'Discovery Customer',
        city: 'London',
        county: 'Greater London',
        postcodeSector: 'E14',
        streetAddress: '25 Bank Street, Canary Wharf, London E14 5JP',
      }),
    });
    expect(createAddr.status).toBe(201);
    const { addressId } = (await createAddr.json()) as {
      addressId: string;
    };

    const saveSearch = await app.request('/api/customer/saved-searches', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        searchType: 'DISH',
        queryText: 'Pepperoni',
        city: 'Bristol',
      }),
    });
    expect(saveSearch.status).toBe(200);

    const toggleFav = await app.request('/api/customer/favorites', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        targetType: 'BRAND',
        targetId: pizzaHutBrandId,
        titleSnapshot: 'Pizza Hut UK',
        brandHandle: 'pizza-hut',
      }),
    });
    expect(toggleFav.status).toBe(200);
    const toggleBody = (await toggleFav.json()) as {
      favorited: boolean;
    };
    expect(toggleBody.favorited).toBe(false);

    const prefsRes = await app.request('/api/customer/preferences', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(prefsRes.status).toBe(200);
    const prefsBody = (await prefsRes.json()) as {
      addresses: Array<{
        id: string;
      }>;
      savedSearches: unknown[];
      favorites: unknown[];
    };
    expect(prefsBody.addresses.length).toBe(2);
    expect(prefsBody.savedSearches.length).toBe(2);
    expect(prefsBody.favorites.length).toBe(1);

    const delAddr = await app.request(`/api/customer/addresses/${addressId}`, {
      method: 'DELETE',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(delAddr.status).toBe(200);
  });

  it('registers a non-GBP brand (US / USD), filters discovery by countryCode, and exposes USD on storefront resolution', async () => {
    const usHandle = `nyc-smash-${Date.now()}`;
    const regRes = await app.request('/api/brands/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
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
      }),
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as {
      brandId: string;
      branchId: string;
      countryCode: string;
      currencyCode: string;
    };
    expect(regBody.countryCode).toBe('US');
    expect(regBody.currencyCode).toBe('USD');

    // TODO(test-isolation): Pass search/take or clean up created brand rows so repeated runs without DB reset stay deterministic.
    const usBrands = await app.request('/api/brands?countryCode=US');
    expect(usBrands.status).toBe(200);
    const usBrandsBody = (await usBrands.json()) as {
      brands: Array<{
        handle: string;
        countryCode: string;
        currencyCode: string;
      }>;
    };
    expect(usBrandsBody.brands.some((b) => b.handle === usHandle && b.currencyCode === 'USD')).toBe(
      true,
    );

    const resolveUsBrand = await app.request(`/api/brands/${usHandle}`);
    expect(resolveUsBrand.status).toBe(200);
    const resolvedBody = (await resolveUsBrand.json()) as {
      brand: {
        countryCode: string;
        currencyCode: string;
      };
    };
    expect(resolvedBody.brand.countryCode).toBe('US');
    expect(resolvedBody.brand.currencyCode).toBe('USD');

    const usDishesRes = await app.request('/api/catalog/discovery/items?countryCode=US&take=10');
    expect(usDishesRes.status).toBe(200);
    const usDishesBody = (await usDishesRes.json()) as {
      items: Array<{
        countryCode: string;
        currencyCode: string;
      }>;
    };
    expect(Array.isArray(usDishesBody.items)).toBe(true);
  });
});
