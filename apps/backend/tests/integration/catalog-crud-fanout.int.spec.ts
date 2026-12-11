import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@/app';

const app = createApp();

async function loginPos(credentials: {
  brandHandle: string;
  identifier: string;
  password: string;
  branchId?: string;
}): Promise<string> {
  const res = await app.request('/api/pos/auth/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify(credentials),
  });
  const body = (await res.json()) as {
    token?: string;
  };
  return body.token ?? '';
}

describe('catalog-crud-fanout — Category/Item/Modifier CRUD, Brand Snapshot Fan-Out & Override Semantics', () => {
  const uniqueSuffix = randomUUID().slice(0, 8);
  const brandHandle = `fanout-grill-${uniqueSuffix}`;
  const ownerEmail = `owner-${uniqueSuffix}@example.com`;
  const ownerPassword = 'Password123!';

  let brandId = '';
  let primaryBranchId = '';
  let secondaryBranchId = '';
  let baseMenuItemId = '';
  let ownerToken = '';

  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();

    const regRes = await app.request('/api/brands/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        brandName: `Fanout Grill ${uniqueSuffix}`,
        handle: brandHandle,
        countryCode: 'GB',
        currencyCode: 'GBP',
        kitchenType: 'BRAND_BRANCH',
        isMultiBranchEnterprise: true,
        branchName: 'Central Kitchen',
        city: 'London',
        postcodeSector: 'E1',
        streetAddress: '10 Brick Lane, London E1 6RF',
        contactPersonName: 'Owner',
        contactPersonPhone: '+44-20-7946-0123',
        ownerName: 'Brand Owner',
        ownerEmail,
        ownerPassword,
      }),
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as {
      brandId: string;
      branchId: string;
    };
    brandId = regBody.brandId;
    primaryBranchId = regBody.branchId;

    ownerToken = await loginPos({
      brandHandle,
      identifier: ownerEmail,
      password: ownerPassword,
      branchId: primaryBranchId,
    });
    expect(ownerToken).toBeTruthy();

    const secondBranchRes = await app.request('/api/pos/brands/branches', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        brandId,
        name: 'West End Branch',
        city: 'London',
        kitchenType: 'BRAND_BRANCH',
        postcodeSector: 'W1',
        streetAddress: '25 Oxford Street, London W1D 2DW',
        contactPersonName: 'Manager',
        contactPersonPhone: '+44-20-7946-0456',
      }),
    });
    expect(secondBranchRes.status).toBe(201);
    const secondBody = (await secondBranchRes.json()) as {
      branchId: string;
    };
    secondaryBranchId = secondBody.branchId;

    const createBaseCat = await app.request('/api/pos/catalog/categories', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        brandId,
        name: `Core Burgers ${uniqueSuffix}`,
        sortWeight: 1,
      }),
    });
    expect(createBaseCat.status).toBe(201);
    const { categoryId: defaultCategoryId } = (await createBaseCat.json()) as {
      categoryId: string;
    };

    const baseItemRes = await app.request('/api/pos/catalog/items', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        brandId,
        categoryId: defaultCategoryId,
        branchId: null,
        name: 'Signature Classic Burger',
        basePrice: 12.5,
      }),
    });
    expect(baseItemRes.status).toBe(201);
    const baseItemBody = (await baseItemRes.json()) as {
      menuItemId: string;
    };
    baseMenuItemId = baseItemBody.menuItemId;
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('creates/updates category, fans out brand-wide item + modifiers across all branches, and enforces 409 CATEGORY_IN_USE', async () => {
    const catName = `Seasonal Specials ${randomUUID().slice(0, 6)}`;
    const createCat = await app.request('/api/pos/catalog/categories', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        brandId,
        name: catName,
        sortWeight: 5,
      }),
    });
    expect(createCat.status).toBe(201);
    const { categoryId } = (await createCat.json()) as {
      categoryId: string;
    };

    const patchCat = await app.request(`/api/pos/catalog/categories/${categoryId}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: `${catName} Updated`,
        sortWeight: 3,
      }),
    });
    expect(patchCat.status).toBe(200);

    const createBrandItem = await app.request('/api/pos/catalog/items', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        brandId,
        categoryId,
        branchId: null,
        name: 'Truffle Mushroom Feast',
        description: 'Brand-wide seasonal special',
        basePrice: 17.5,
        vatRate: 20,
        allergenFlags: [
          'GLUTEN',
          'DAIRY',
        ],
        ingredientTags: [
          'truffle',
          'mushroom',
        ],
        kdsTarget: 'KITCHEN_SCREEN',
      }),
    });
    expect(createBrandItem.status).toBe(201);
    const { menuItemId } = (await createBrandItem.json()) as {
      menuItemId: string;
    };

    const upsertMods = await app.request(`/api/pos/catalog/items/${menuItemId}/modifiers`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        modifiers: [
          {
            name: 'Stuffed Mozzarella Crust',
            extraPrice: 2.5,
          },
          {
            name: 'Extra Black Truffle Oil',
            extraPrice: 1.75,
          },
        ],
      }),
    });
    expect(upsertMods.status).toBe(200);
    const modsBody = (await upsertMods.json()) as {
      modifiers: Array<{
        id: string;
        name: string;
        extraPrice: number;
      }>;
    };
    expect(modsBody.modifiers).toHaveLength(2);

    for (const targetBranchId of [
      primaryBranchId,
      secondaryBranchId,
    ]) {
      const snapRes = await app.request(`/api/catalog/branches/${targetBranchId}/menu`);
      expect(snapRes.status).toBe(200);
      const snap = (await snapRes.json()) as {
        categories: Array<{
          id: string;
          items: Array<{
            id: string;
            modifiers: Array<{
              id: string;
            }>;
          }>;
        }>;
      };
      const matchedCat = snap.categories.find((c) => c.id === categoryId);
      const matchedItem = matchedCat?.items.find((i) => i.id === menuItemId);
      expect(matchedItem).toBeDefined();
      expect(matchedItem?.modifiers).toHaveLength(2);
    }

    const delCatInUse = await app.request(`/api/pos/catalog/categories/${categoryId}`, {
      method: 'DELETE',
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    expect(delCatInUse.status).toBe(409);

    const foreignModId = modsBody.modifiers[0]?.id ?? '';
    const badSync = await app.request('/api/pos/orders/sync', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        orders: [
          {
            clientOrderId: `POS-BADMOD-${randomUUID().slice(0, 8)}`,
            posTerminalId: 'POS-01',
            posReceiptNumber: 'R-8801',
            occurredAt: new Date().toISOString(),
            orderSource: 'POS',
            paymentMethod: 'CASH',
            items: [
              {
                menuItemId: baseMenuItemId,
                quantity: 1,
                modifierIds: [
                  foreignModId,
                ],
              },
            ],
          },
        ],
      }),
    });
    expect(badSync.status).toBe(400);

    const delItem = await app.request(`/api/pos/catalog/items/${menuItemId}`, {
      method: 'DELETE',
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    expect(delItem.status).toBe(200);

    const delCatOk = await app.request(`/api/pos/catalog/categories/${categoryId}`, {
      method: 'DELETE',
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    expect(delCatOk.status).toBe(200);
  });

  it('exposes full POS branch catalog read model, enforces rowVersion lock (409), and safely patches/clears overrides', async () => {
    const posCatRes = await app.request(`/api/pos/catalog/branches/${primaryBranchId}/items`, {
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    expect(posCatRes.status).toBe(200);
    const posCatalog = (await posCatRes.json()) as {
      brandId: string;
      branchId: string;
      canManageBrandCatalog: boolean;
      items: Array<{
        id: string;
        rowVersion: number;
      }>;
    };
    expect(posCatalog.canManageBrandCatalog).toBe(true);
    const targetItem = posCatalog.items.find((i) => i.id === baseMenuItemId);
    expect(targetItem).toBeDefined();

    const stalePatch = await app.request(`/api/pos/catalog/items/${baseMenuItemId}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        expectedRowVersion: 9999,
        description: 'Stale write attempt',
      }),
    });
    expect(stalePatch.status).toBe(409);

    const setDirect = await app.request('/api/pos/catalog/pricing-policy', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        brandId,
        menuPricingMode: 'BRANCH_DIRECT',
        maxDirectPriceDeltaPercent: 25,
        allowBranchLocalItems: true,
        maxDirectOrderDiscountPercent: 15,
        allowFullCompWaiveOff: false,
        requireReasonForCompOrDiscount: true,
        maxDirectRefundAmount: 25,
      }),
    });
    expect(setDirect.status).toBe(200);

    const setOverride = await app.request(
      `/api/pos/catalog/branches/${primaryBranchId}/menu/${baseMenuItemId}`,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          isIncluded: true,
          isAvailable: true,
          proposedPrice: 19.5,
        }),
      },
    );
    expect(setOverride.status).toBe(200);

    const toggleAvail = await app.request(
      `/api/pos/catalog/branches/${primaryBranchId}/menu/${baseMenuItemId}`,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          isAvailable: false,
        }),
      },
    );
    expect(toggleAvail.status).toBe(200);

    const afterToggle = await app.request(`/api/pos/catalog/branches/${primaryBranchId}/items`, {
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    const afterToggleBody = (await afterToggle.json()) as {
      items: Array<{
        id: string;
        override: {
          isAvailable: boolean;
          priceOverride: number | null;
        };
      }>;
    };
    const toggledItem = afterToggleBody.items.find((i) => i.id === baseMenuItemId);
    expect(toggledItem?.override.isAvailable).toBe(false);
    expect(toggledItem?.override.priceOverride).toBe(19.5);

    const clearOverride = await app.request(
      `/api/pos/catalog/branches/${primaryBranchId}/menu/${baseMenuItemId}`,
      {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({
          isAvailable: true,
          proposedPrice: null,
        }),
      },
    );
    expect(clearOverride.status).toBe(200);

    const afterClear = await app.request(`/api/pos/catalog/branches/${primaryBranchId}/items`, {
      headers: {
        authorization: `Bearer ${ownerToken}`,
      },
    });
    const afterClearBody = (await afterClear.json()) as {
      items: Array<{
        id: string;
        override: {
          isAvailable: boolean;
          priceOverride: number | null;
        };
      }>;
    };
    const clearedItem = afterClearBody.items.find((i) => i.id === baseMenuItemId);
    expect(clearedItem?.override.isAvailable).toBe(true);
    expect(clearedItem?.override.priceOverride).toBeNull();
  });
});
