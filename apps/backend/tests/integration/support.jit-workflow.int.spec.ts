import {
  DomainEventStoreTable,
  pgPool,
  redisClient,
  SupportTicketAuditLogTable,
  sqlSelect,
} from '@foodapp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';
import { withScopedServices } from '../helpers/test-harness';

describe('support.jit-workflow — Brand-Authorized JIT Support Ticket & Audit Trail', () => {
  beforeAll(async () => {
    if (!redisClient.isOpen) await redisClient.connect();
  });

  afterAll(async () => {
    if (redisClient.isOpen) await redisClient.quit();
  });

  it('creates approved ticket with catalog menu attachment, audits platform usage, and blocks post-revocation', async () => {
    const zarasOwnerCtx = buildPosStaffContext({
      actorId: SEED_IDS.ZARAS_OWNER,
      brandId: SEED_IDS.ZARAS_BRAND,
      branchId: SEED_IDS.ZARAS_BRANCH,
    });

    await withScopedServices(zarasOwnerCtx, async (ownerScope) => {
      const supportAccess = ownerScope.get('supportAccessPort');

      // 1. Dispatch CreateApprovedSupportTicket command (persists SupportTicketApproved v1 & projects read row)
      const created = await ownerScope.get('commandBus').dispatch('CreateApprovedSupportTicket', {
        brandId: SEED_IDS.ZARAS_BRAND,
        branchId: SEED_IDS.ZARAS_BRANCH,
        assignedPlatformUserId: SEED_IDS.PLATFORM_ADMIN,
        scopePermission: 'platform:support:catalog-override',
        reason: 'Add-on catalog service: update weekend menu items from photo',
        attachmentUrl: 'https://foodapp.co.uk',
        attachmentNote: 'Please add Lamb Nihari £11.50',
        expiresInHours: 4,
      });

      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const ticketId = created.value.ticketId;

      // 2. Validate ticket grant via SupportAccessPort and record audit trail
      const grantRes = await supportAccess.validateAndAuditTicket({
        ticketId,
        platformUserId: SEED_IDS.PLATFORM_ADMIN,
        requiredScope: 'platform:support:catalog-override',
        expectedBrandId: SEED_IDS.ZARAS_BRAND,
        expectedBranchId: SEED_IDS.ZARAS_BRANCH,
        httpMethod: 'POST',
        httpPath: '/api/pos/catalog/items',
        targetResourceId: 'item-new-1',
      });
      expect(grantRes.ok).toBe(true);

      const aCols = SupportTicketAuditLogTable.cols;
      const auditQuery = sqlSelect(SupportTicketAuditLogTable)
        .select([
          aCols.id,
        ])
        .whereEq(aCols.ticketId, ticketId)
        .compile();
      const auditRows = await pgPool.query(auditQuery.text, Array.from(auditQuery.params));
      expect(auditRows.rows).toHaveLength(1);
      // 3. Revoke ticket (rehydrates v1 -> raises SupportTicketRevoked v2 -> updates SupportTicketTable)
      const revoked = await ownerScope.get('commandBus').dispatch('RevokeSupportTicket', {
        ticketId,
      });
      expect(revoked.ok).toBe(true);

      // 4. Confirm DomainEventStore recorded both v1 and v2 events
      const eCols = DomainEventStoreTable.cols;
      const eventQuery = sqlSelect(DomainEventStoreTable)
        .select([
          eCols.eventType,
          eCols.version,
        ])
        .whereEq(eCols.aggregateId, ticketId)
        .orderBy(eCols.version, 'ASC')
        .compile();
      const eventRows = await pgPool.query<{
        eventType: string;
        version: number;
      }>(eventQuery.text, Array.from(eventQuery.params));
      expect(eventRows.rows.map((r) => `${r.eventType}:v${r.version}`)).toEqual([
        'SupportTicketApproved:v1',
        'SupportTicketRevoked:v2',
      ]);

      // 5. Subsequent platform access attempts must be rejected
      const afterRevoke = await supportAccess.validateAndAuditTicket({
        ticketId,
        platformUserId: SEED_IDS.PLATFORM_ADMIN,
        requiredScope: 'platform:support:catalog-override',
        expectedBrandId: SEED_IDS.ZARAS_BRAND,
        expectedBranchId: SEED_IDS.ZARAS_BRANCH,
        httpMethod: 'POST',
        httpPath: '/api/pos/catalog/items',
      });
      expect(afterRevoke.ok).toBe(false);
    });
  });
});
