import { ProcessedEventTable, SupportTicketTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { SupportTicketApprovedPayload } from '@/support/domain/support-ticket-aggregate';

// Idempotent read-model EventHandler projecting SupportTicketApproved onto SupportTicketTable
export class SupportTicketApprovedEventHandler
  implements EventHandler<SupportTicketApprovedPayload>
{
  public static readonly CONSUMER_NAME = 'SupportTicketApprovedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<SupportTicketApprovedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      SupportTicketApprovedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never double-insert SupportTicketTable rows
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: SupportTicketApprovedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      await tx.execute(
        sqlInsert(SupportTicketTable)
          .values({
            id: p.ticketId,
            brandId: p.brandId,
            branchId: p.branchId,
            requestedByStaffId: p.requestedByStaffId,
            approvedByStaffId: p.approvedByStaffId,
            approvedAt: new Date(p.approvedAt),
            assignedPlatformUserId: p.assignedPlatformUserId,
            scopePermission: p.scopePermission,
            reason: p.reason,
            attachmentUrl: p.attachmentUrl,
            attachmentNote: p.attachmentNote,
            status: 'APPROVED',
            expiresAt: new Date(p.expiresAt),
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
