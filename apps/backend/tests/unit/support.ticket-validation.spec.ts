import { describe, expect, it } from 'vitest';
import {
  evaluateSupportTicketAccess,
  type SupportTicketRecord,
} from '@/support/domain/support-ticket';
import { SEED_IDS } from '../helpers/test-fixtures';

const baseTicket: SupportTicketRecord = {
  id: SEED_IDS.SUPPORT_TICKET,
  brandId: SEED_IDS.ZARAS_BRAND,
  branchId: SEED_IDS.ZARAS_BRANCH,
  requestedByStaffId: SEED_IDS.ZARAS_OWNER,
  approvedByStaffId: SEED_IDS.ZARAS_OWNER,
  approvedAt: new Date('2026-11-24T10:00:00.000Z'),
  assignedPlatformUserId: SEED_IDS.PLATFORM_ADMIN,
  scopePermission: 'platform:support:catalog-override',
  reason: 'Menu photo update',
  attachmentUrl: 'https://foodapp.co.uk',
  attachmentNote: 'Update Biryani price',
  status: 'APPROVED',
  expiresAt: new Date('2026-11-24T18:00:00.000Z'),
};

describe('support.ticket-validation — JIT Support Ticket Invariants', () => {
  const now = new Date('2026-11-24T12:00:00.000Z');

  it('grants scoped access when ticket is APPROVED, unexpired, and matches assignee, scope, and tenant', () => {
    const res = evaluateSupportTicketAccess({
      ticket: baseTicket,
      platformUserId: SEED_IDS.PLATFORM_ADMIN,
      requiredScope: 'platform:support:catalog-override',
      expectedBrandId: SEED_IDS.ZARAS_BRAND,
      expectedBranchId: SEED_IDS.ZARAS_BRANCH,
      now,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.ticketId).toBe(baseTicket.id);
      expect(res.value.scopePermission).toBe('platform:support:catalog-override');
    }
  });

  it('rejects expired, revoked, wrong-scope, wrong-assignee, and cross-branch tickets', () => {
    expect(
      evaluateSupportTicketAccess({
        ticket: {
          ...baseTicket,
          expiresAt: new Date('2026-11-24T11:59:59.000Z'),
        },
        platformUserId: SEED_IDS.PLATFORM_ADMIN,
        now,
      }).ok,
    ).toBe(false);

    expect(
      evaluateSupportTicketAccess({
        ticket: {
          ...baseTicket,
          status: 'REVOKED',
        },
        platformUserId: SEED_IDS.PLATFORM_ADMIN,
        now,
      }).ok,
    ).toBe(false);

    expect(
      evaluateSupportTicketAccess({
        ticket: baseTicket,
        platformUserId: SEED_IDS.PLATFORM_ADMIN,
        requiredScope: 'platform:support:billing-settle',
        now,
      }).ok,
    ).toBe(false);

    expect(
      evaluateSupportTicketAccess({
        ticket: baseTicket,
        platformUserId: SEED_IDS.CUSTOMER_BOB,
        now,
      }).ok,
    ).toBe(false);

    expect(
      evaluateSupportTicketAccess({
        ticket: baseTicket,
        platformUserId: SEED_IDS.PLATFORM_ADMIN,
        expectedBranchId: SEED_IDS.NON_EXISTENT,
        now,
      }).ok,
    ).toBe(false);
  });
});
