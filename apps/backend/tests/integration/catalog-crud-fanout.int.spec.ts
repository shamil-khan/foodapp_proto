import { randomUUID } from 'node:crypto';
import { redisClient } from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginPosStaff, registerBrandWithOtp } from '../helpers/api-client';
import { SEED_IDS } from '../helpers/test-fixtures';
import { createInProcessHttpClient } from '../helpers/test-harness';

const client = createInProcessHttpClient();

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

    const regRes = await registerBrandWithOtp(client, {
      brandName: `Fanout Grill ${uniqueSuffix}`,
      handle: brandHandle,
      brandType: 'MULTI_BRANCH',
      countryCode: 'GB',
      currencyCode: 'GBP',
      planId: SEED_IDS.GB_MULTI_STANDARD_PLAN,
      branchName: 'Central Kitchen',
      city: 'London',
      postcodeSector: 'E1',
      streetAddress: '10 Brick Lane, London E1 6RF',
      contactPersonName: 'Owner',
      contactPersonPhone: '+44-20-7946-0123',
      ownerName: 'Brand Owner',
      ownerEmail,
      ownerPassword,
    });
    expect(regRes.status).toBe(201);
    brandId = regRes.body.brandId;
    primaryBranchId = regRes.body.branchId;

    ownerToken = await loginPosStaff(client, {
      brandHandle,
      identifier: ownerEmail,
      password: ownerPassword,
      branchId: primaryBranchId,
    });
    expect(ownerToken).toBeTruthy();

    const secondBranchRes = await client.post<{
      branchId: string;
    }>(
      '/api/pos/brands/branches',
      {
        brandId,
        name: 'West End Branch',
        city: 'London',
        postcodeSector: 'W1',
        streetAddress: '25 Oxford Street, London W1D 2DW',
        contactPersonName: 'Manager',
        contactPersonPhone: '+44-20-7946-0456',
      },
      {
        token: ownerToken,
      },
    );
    expect(secondBranchRes.status).toBe(201);
    secondaryBranchId = secondBranchRes.body.branchId;

    const createBaseCat = await client.post<{
      categoryId: string;
    }>(
      '/api/pos/catalog/categories',
      {
        brandId,
        name: `Core Burgers ${uniqueSuffix}`,
        sortWeight: 1,
      },
      {
        token: ownerToken,
      },
    );
    expect(createBaseCat.status).toBe(201);
    const defaultCategoryId = createBaseCat.body.categoryId;

    const baseItemRes = await client.post<{
      catalogItemId: string;
    }>(
      '/api/pos/catalog/items',
      {
        brandId,
        categoryId: defaultCategoryId,
        branchId: null,
        name: 'Signature Classic Burger',
        basePrice: 12.5,
      },
      {
        token: ownerToken,
      },
    );
    expect(baseItemRes.status).toBe(201);
    baseMenuItemId = baseItemRes.body.catalogItemId;
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('creates/updates category, fans out brand-wide item + modifiers across all branches, and enforces 409 CATEGORY_IN_USE', async () => {
    const catName = `Seasonal Specials ${randomUUID().slice(0, 6)}`;
    const createCat = await client.post<{
      categoryId: string;
    }>(
      '/api/pos/catalog/categories',
      {
        brandId,
        name: catName,
        sortWeight: 5,
      },
      {
        token: ownerToken,
      },
    );
    expect(createCat.status).toBe(201);
    const { categoryId } = createCat.body;

    const patchCat = await client.patch(
      `/api/pos/catalog/categories/${categoryId}`,
      {
        name: `${catName} Updated`,
        sortWeight: 3,
      },
      {
        token: ownerToken,
      },
    );
    expect(patchCat.status).toBe(200);

    const createBrandItem = await client.post<{
      catalogItemId: string;
    }>(
      '/api/pos/catalog/items',
      {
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
      },
      {
        token: ownerToken,
      },
    );
    expect(createBrandItem.status).toBe(201);
    const { catalogItemId: menuItemId } = createBrandItem.body;

    const upsertMods = await client.put<{
      modifiers: Array<{
        id: string;
        name: string;
        extraPrice: number;
      }>;
    }>(
      `/api/pos/catalog/items/${menuItemId}/modifiers`,
      {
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
      },
      {
        token: ownerToken,
      },
    );
    expect(upsertMods.status).toBe(200);
    expect(upsertMods.body.modifiers).toHaveLength(2);

    for (const targetBranchId of [
      primaryBranchId,
      secondaryBranchId,
    ]) {
      const snapRes = await client.get<{
        categories: Array<{
          id: string;
          items: Array<{
            id: string;
            modifiers: Array<{
              id: string;
            }>;
          }>;
        }>;
      }>(`/api/catalog/branches/${targetBranchId}/menu`);
      expect(snapRes.status).toBe(200);
      const matchedCat = snapRes.body.categories.find((c) => c.id === categoryId);
      const matchedItem = matchedCat?.items.find((i) => i.id === menuItemId);
      expect(matchedItem).toBeDefined();
      expect(matchedItem?.modifiers).toHaveLength(2);
    }

    const delCatInUse = await client.delete(`/api/pos/catalog/categories/${categoryId}`, {
      token: ownerToken,
    });
    expect(delCatInUse.status).toBe(409);

    const foreignModId = upsertMods.body.modifiers[0]?.id ?? '';
    const badSync = await client.post(
      '/api/pos/orders/sync',
      {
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
                catalogItemId: baseMenuItemId,
                quantity: 1,
                modifierIds: [
                  foreignModId,
                ],
              },
            ],
          },
        ],
      },
      {
        token: ownerToken,
      },
    );
    expect(badSync.status).toBe(400);

    expect(
      (
        await client.delete(`/api/pos/catalog/items/${menuItemId}`, {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await client.delete(`/api/pos/catalog/categories/${categoryId}`, {
          token: ownerToken,
        })
      ).status,
    ).toBe(200);
  });

  it('exposes full POS branch catalog read model, enforces rowVersion lock (409), and safely patches/clears overrides', async () => {
    const posCatRes = await client.get<{
      canManageBrandCatalog: boolean;
      items: Array<{
        id: string;
        rowVersion: number;
      }>;
    }>(`/api/pos/catalog/branches/${primaryBranchId}/items`, {
      token: ownerToken,
    });
    expect(posCatRes.status).toBe(200);
    expect(posCatRes.body.canManageBrandCatalog).toBe(true);
    expect(posCatRes.body.items.find((i) => i.id === baseMenuItemId)).toBeDefined();

    const stalePatch = await client.patch(
      `/api/pos/catalog/items/${baseMenuItemId}`,
      {
        expectedRowVersion: 9999,
        description: 'Stale write attempt',
      },
      {
        token: ownerToken,
      },
    );
    expect(stalePatch.status).toBe(409);

    const setDirect = await client.put(
      '/api/pos/catalog/pricing-policy',
      {
        brandId,
        menuPricingMode: 'BRANCH_DIRECT',
        maxDirectPriceDeltaPercent: 25,
        allowBranchLocalItems: true,
        maxDirectOrderDiscountPercent: 15,
        allowFullCompWaiveOff: false,
        requireReasonForCompOrDiscount: true,
        maxDirectRefundAmount: 25,
      },
      {
        token: ownerToken,
      },
    );
    expect(setDirect.status).toBe(200);

    const overridePath = `/api/pos/catalog/branches/${primaryBranchId}/menu/${baseMenuItemId}`;
    expect(
      (
        await client.put(
          overridePath,
          {
            isIncluded: true,
            isAvailable: true,
            proposedPrice: 19.5,
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await client.put(
          overridePath,
          {
            isAvailable: false,
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    const afterToggle = await client.get<{
      items: Array<{
        id: string;
        override: {
          isAvailable: boolean;
          priceOverride: number | null;
        };
      }>;
    }>(`/api/pos/catalog/branches/${primaryBranchId}/items`, {
      token: ownerToken,
    });
    const toggledItem = afterToggle.body.items.find((i) => i.id === baseMenuItemId);
    expect(toggledItem?.override.isAvailable).toBe(false);
    expect(toggledItem?.override.priceOverride).toBe(19.5);

    expect(
      (
        await client.put(
          overridePath,
          {
            isAvailable: true,
            proposedPrice: null,
          },
          {
            token: ownerToken,
          },
        )
      ).status,
    ).toBe(200);

    const afterClear = await client.get<{
      items: Array<{
        id: string;
        override: {
          isAvailable: boolean;
          priceOverride: number | null;
        };
      }>;
    }>(`/api/pos/catalog/branches/${primaryBranchId}/items`, {
      token: ownerToken,
    });
    const clearedItem = afterClear.body.items.find((i) => i.id === baseMenuItemId);
    expect(clearedItem?.override.isAvailable).toBe(true);
    expect(clearedItem?.override.priceOverride).toBeNull();
  });
});
