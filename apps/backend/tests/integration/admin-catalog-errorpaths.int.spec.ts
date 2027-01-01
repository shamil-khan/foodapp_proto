import { randomUUID } from 'node:crypto';
import { CatalogItemTable, pgPool, redisClient, sqlSelect } from '@foodapp/db';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { globalErrorHandler } from '@/errorHandler';
import { BadRequestError, NotFoundError } from '@/errors';
import { LoyaltyController } from '@/loyalty/services/loyalty-controller';
import {
  buildCustomerContext,
  buildPlatformAdminContext,
  buildPosStaffContext,
  SEED_IDS,
} from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

describe('admin-catalog-errorpaths — Admin Brand Provisioning, Catalog Price Sync, RedisIdempotencyStore & ErrorHandler', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('exercises CreateBrandByAdminHandler & UpdateBrandStatusByAdminHandler with PLATFORM_ADMIN_PERMISSIONS', async () => {
    await withScopedServices(buildPlatformAdminContext(), async (scope) => {
      const handle = `admin-prov-${Date.now()}`;
      const created = await scope.get('commandBus').dispatch('CreateBrandByAdmin', {
        brandName: 'Admin Provisioned Grill',
        handle,
        countryCode: 'GB',
        currencyCode: 'GBP',
        brandType: 'CLOUD_KITCHEN',
        city: 'Manchester',
        postcodeSector: 'M1',
        streetAddress: '45 Deansgate, Manchester M3 2AY',
        contactPersonName: 'Omar',
        contactPersonPhone: '+44-161-496-0111',
        ownerName: 'Omar',
        ownerEmail: `omar-${Date.now()}@example.com`,
        ownerPassword: 'Password123!',
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const suspend = await scope.get('commandBus').dispatch('UpdateBrandStatusByAdmin', {
        brandId: created.value.brandId,
        isActive: false,
      });
      expect(suspend.ok).toBe(true);

      const reactivate = await scope.get('commandBus').dispatch('UpdateBrandStatusByAdmin', {
        brandId: created.value.brandId,
        isActive: true,
      });
      expect(reactivate.ok).toBe(true);

      const missing = await scope.get('commandBus').dispatch('UpdateBrandStatusByAdmin', {
        brandId: SEED_IDS.NON_EXISTENT,
        isActive: false,
      });
      expect(missing.ok).toBe(false);
    });
  });

  it('exercises UpdateCatalogItemPriceHandler optimistic locking & BranchCatalogSyncSaga snapshot rebuild', async () => {
    await withScopedServices(buildPosStaffContext(), async (scope) => {
      const cols = CatalogItemTable.cols;
      const verQuery = sqlSelect(CatalogItemTable)
        .select([
          cols.rowVersion,
          cols.basePrice,
        ])
        .whereEq(cols.id, SEED_IDS.MARGHERITA_ITEM)
        .compile();
      const verRes = await pgPool.query<{
        rowVersion: number;
        basePrice: string;
      }>(verQuery.text, Array.from(verQuery.params));
      const currentVersion = Number(verRes.rows[0]?.rowVersion ?? 1);
      const originalPrice = Number(verRes.rows[0]?.basePrice ?? 15.99);

      const negRes = await scope.get('commandBus').dispatch('UpdateCatalogItemPrice', {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        catalogItemId: SEED_IDS.MARGHERITA_ITEM,
        newBasePrice: -5,
        expectedRowVersion: currentVersion,
      });
      expect(negRes.ok).toBe(false);

      const okRes = await scope.get('commandBus').dispatch('UpdateCatalogItemPrice', {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        catalogItemId: SEED_IDS.MARGHERITA_ITEM,
        newBasePrice: originalPrice + 1,
        expectedRowVersion: currentVersion,
      });
      expect(okRes.ok).toBe(true);

      const staleRes = await scope.get('commandBus').dispatch('UpdateCatalogItemPrice', {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        catalogItemId: SEED_IDS.MARGHERITA_ITEM,
        newBasePrice: originalPrice,
        expectedRowVersion: currentVersion,
      });
      expect(staleRes.ok).toBe(false);

      const restoreRes = await scope.get('commandBus').dispatch('UpdateCatalogItemPrice', {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        catalogItemId: SEED_IDS.MARGHERITA_ITEM,
        newBasePrice: originalPrice,
        expectedRowVersion: currentVersion + 1,
      });
      expect(restoreRes.ok).toBe(true);

      const crossTenantPriceRes = await scope.get('commandBus').dispatch('UpdateCatalogItemPrice', {
        branchId: SEED_IDS.CLIFTON_BRANCH,
        catalogItemId: SEED_IDS.PIZZAIN_ITEM,
        newBasePrice: 99.99,
        expectedRowVersion: 1,
      });
      expect(crossTenantPriceRes.ok).toBe(false);
      if (!crossTenantPriceRes.ok) {
        expect(crossTenantPriceRes.error.code).toBe('TENANT_FORBIDDEN');
      }

      await expect(
        scope.get('queryBus').ask('GetPricingPolicy', {
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          branchId: SEED_IDS.PIZZAIN_BRANCH,
        }),
      ).rejects.toMatchObject({
        code: 'BRANCH_NOT_FOUND',
      });

      const idempStore = scope.get('idempotencyStore');
      const testKey = `cov-idemp-${randomUUID()}`;
      expect(await idempStore.acquireLock(testKey, 10)).toBe(true);
      expect(await idempStore.acquireLock(testKey, 10)).toBe(false);
      await idempStore.saveRecord(
        testKey,
        {
          requestHash: 'abc',
          status: 201,
          body: {
            ok: true,
          },
        },
        10,
      );
      expect((await idempStore.getRecord(testKey))?.status).toBe(201);
      await idempStore.releaseLock(testKey);
    });
  });

  it('exercises LoyaltyController.getMyWallet with CUSTOMER_PERMISSIONS and globalErrorHandler', async () => {
    await withScopedServices(
      buildCustomerContext(SEED_IDS.CUSTOMER_ALICE, {
        permissions: [
          'storefront:order:place',
          'storefront:order:read',
          'loyalty:wallet:read',
          'loyalty:read' as never,
        ],
      }),
      async (customerScope) => {
        const controller = new LoyaltyController(
          customerScope.get('commandBus'),
          customerScope.get('queryBus'),
          customerScope.get('request'),
        );
        const fakeCtx = {
          json: (body: unknown, status: number) => ({
            body,
            status,
          }),
        };
        const res = (await controller.getMyWallet(fakeCtx as never, {
          scope: 'PLATFORM',
        })) as unknown as {
          status: number;
        };
        expect(res.status).toBe(200);
      },
    );

    const errApp = new Hono();
    errApp.onError(globalErrorHandler as never);
    errApp.get('/not-found', () => {
      throw new NotFoundError('Missing entity');
    });
    errApp.get('/bad-req', () => {
      throw new BadRequestError('Bad input');
    });
    errApp.get('/boom', () => {
      throw new Error('Unexpected failure');
    });

    expect((await errApp.request('/not-found')).status).toBe(404);
    expect((await errApp.request('/bad-req')).status).toBe(400);
    expect((await errApp.request('/boom')).status).toBe(500);
  });
});
