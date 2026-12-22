import { describe, expect, it } from 'vitest';
import { SupportTicketApprovedEventHandler } from '@/support/application/events/support-ticket-approved-event-handler';
import { SupportTicketRevokedEventHandler } from '@/support/application/events/support-ticket-revoked-event-handler';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { SEED_IDS } from '../helpers/test-fixtures';

describe('support.event-handlers — Idempotent Read-Model Projection Handlers', () => {
  it('inserts SupportTicket row once and skips duplicate SupportTicketApproved deliveries', async () => {
    const claimed = new Set<string>();
    let insertExecutions = 0;

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        const claimId = String(compiled.params?.[0] ?? '');
        if (claimed.has(claimId)) return null;
        claimed.add(claimId);
        return {
          eventId: claimId,
        };
      },
      execute: async () => {
        insertExecutions += 1;
        return 1;
      },
    });

    const handler = new SupportTicketApprovedEventHandler(uow);
    const event = {
      eventId: 'evt-sup-app-1',
      aggregateId: SEED_IDS.SUPPORT_TICKET,
      aggregateType: 'SupportTicketAggregate',
      eventType: 'SupportTicketApproved',
      version: 1,
      occurredAt: new Date(),
      payload: {
        ticketId: SEED_IDS.SUPPORT_TICKET,
        brandId: SEED_IDS.ZARAS_BRAND,
        branchId: SEED_IDS.ZARAS_BRANCH,
        requestedByStaffId: SEED_IDS.ZARAS_OWNER,
        approvedByStaffId: SEED_IDS.ZARAS_OWNER,
        approvedAt: '2026-12-19T00:00:00.000Z',
        assignedPlatformUserId: SEED_IDS.PLATFORM_ADMIN,
        scopePermission: 'platform:support:catalog-override' as const,
        reason: 'Menu update',
        attachmentUrl: null,
        attachmentNote: null,
        expiresAt: '2026-12-19T04:00:00.000Z',
      },
      metadata: {
        actorId: SEED_IDS.ZARAS_OWNER,
        brandId: SEED_IDS.ZARAS_BRAND,
      },
    };

    await handler.execute(event);
    await handler.execute(event);

    expect(insertExecutions).toBe(1);
  });

  it('updates SupportTicket status once and skips duplicate SupportTicketRevoked deliveries', async () => {
    const claimed = new Set<string>();
    let updateExecutions = 0;

    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        const claimId = String(compiled.params?.[0] ?? '');
        if (claimed.has(claimId)) return null;
        claimed.add(claimId);
        return {
          eventId: claimId,
        };
      },
      execute: async () => {
        updateExecutions += 1;
        return 1;
      },
    });

    const handler = new SupportTicketRevokedEventHandler(uow);
    const event = {
      eventId: 'evt-sup-rev-1',
      aggregateId: SEED_IDS.SUPPORT_TICKET,
      aggregateType: 'SupportTicketAggregate',
      eventType: 'SupportTicketRevoked',
      version: 2,
      occurredAt: new Date(),
      payload: {
        ticketId: SEED_IDS.SUPPORT_TICKET,
        brandId: SEED_IDS.ZARAS_BRAND,
        revokedByStaffId: SEED_IDS.ZARAS_OWNER,
        revokedAt: '2026-12-19T01:00:00.000Z',
      },
      metadata: {
        actorId: SEED_IDS.ZARAS_OWNER,
        brandId: SEED_IDS.ZARAS_BRAND,
      },
    };

    await handler.execute(event);
    await handler.execute(event);

    expect(updateExecutions).toBe(1);
  });
});
