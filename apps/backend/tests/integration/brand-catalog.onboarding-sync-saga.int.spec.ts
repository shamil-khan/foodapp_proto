import { randomUUID } from 'node:crypto';
import {
  ANONYMOUS_ACTOR_ID,
  BrandStaffTable,
  BrandTable,
  PricingPolicyTable,
  pgPool,
  redisClient,
  sqlSelect,
} from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildRequestContext, SEED_IDS } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

describe('brand-catalog.onboarding-sync-saga — All-or-Nothing Onboarding Rollback & BranchCatalogSyncSaga', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('rolls back all brand, iam, and catalog rows when BrandOnboardingStepFailed fires so handle can be retried', async () => {
    await withScopedServices(
      buildRequestContext({
        actorSource: 'PLATFORM_STAFF',
        actorId: SEED_IDS.PLATFORM_ADMIN,
      }),
      async (scope) => {
        const handle = `rollback-brand-${Date.now()}`;
        const reg = await scope.get('commandBus').dispatch('RegisterBrand', {
          skipOtpForAdmin: true,
          brandName: 'Rollback Test Kitchen',
          handle,
          brandType: 'HOME_KITCHEN',
          countryCode: 'GB',
          currencyCode: 'GBP',
          planId: SEED_IDS.GB_HOME_STARTER_PLAN,
          billingCycle: 'MONTHLY',
          selectedGatewayCode: 'STRIPE',
          termsAcceptedVersion: '2026.1',
          branchName: 'Rollback Branch',
          city: 'London',
          postcodeSector: 'E1',
          streetAddress: '14 Brick Lane, London E1 6RF',
          contactPersonName: 'Nadia',
          contactPersonPhone: '+44-20-7946-0999',
          ownerName: 'Nadia',
          ownerEmail: `nadia-${Date.now()}@example.com`,
          ownerPassword: 'Password123!',
        });
        expect(reg.ok).toBe(true);
        if (!reg.ok) return;

        const { brandId, branchId, ownerStaffId } = reg.value;

        await scope.get('eventBus').publish([
          {
            eventId: randomUUID(),
            aggregateId: brandId,
            aggregateType: 'CatalogOnboarding',
            eventType: 'BrandOnboardingStepFailed',
            version: 1,
            occurredAt: new Date(),
            payload: {
              brandId,
              branchId,
              ownerStaffId,
              failedStep: 'CATALOG_INITIALIZATION',
              reason: 'Simulated catalog initialization failure',
            },
            metadata: {
              actorId: ANONYMOUS_ACTOR_ID,
              brandId,
            },
          },
        ]);

        const brandQ = sqlSelect(BrandTable)
          .select([
            BrandTable.cols.id,
          ])
          .whereEq(BrandTable.cols.id, brandId)
          .compile();
        const staffQ = sqlSelect(BrandStaffTable)
          .select([
            BrandStaffTable.cols.id,
          ])
          .whereEq(BrandStaffTable.cols.id, ownerStaffId)
          .compile();
        const policyQ = sqlSelect(PricingPolicyTable)
          .select([
            PricingPolicyTable.cols.id,
          ])
          .whereEq(PricingPolicyTable.cols.brandId, brandId)
          .compile();

        const brandRows = await pgPool.query(brandQ.text, Array.from(brandQ.params));
        const staffRows = await pgPool.query(staffQ.text, Array.from(staffQ.params));
        const policyRows = await pgPool.query(policyQ.text, Array.from(policyQ.params));

        expect(brandRows.rows).toHaveLength(0);
        expect(staffRows.rows).toHaveLength(0);
        expect(policyRows.rows).toHaveLength(0);
      },
    );
  });
});
