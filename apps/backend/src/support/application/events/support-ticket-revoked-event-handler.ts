import {
  ProcessedEventTable,
  SupportTicketTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { SupportTicketRevokedPayload } from '@/support/domain/support-ticket-aggregate';

// Idempotent read-model EventHandler projecting SupportTicketRevoked onto SupportTicketTable
export class SupportTicketRevokedEventHandler implements EventHandler<SupportTicketRevokedPayload> {
  public static readonly CONSUMER_NAME = 'SupportTicketRevokedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<SupportTicketRevokedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const tCols = SupportTicketTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      SupportTicketRevokedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Idempotency claim so retries never re-apply status or double-bump rowVersion
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: SupportTicketRevokedEventHandler.CONSUMER_NAME,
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
        sqlUpdate(SupportTicketTable)
          .set({
            status: 'REVOKED',
            revokedByStaffId: p.revokedByStaffId,
            revokedAt: new Date(p.revokedAt),
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(tCols.id, p.ticketId)
          .whereNull(tCols.deletedAt)
          .compile(),
      );
    });
  }
}
