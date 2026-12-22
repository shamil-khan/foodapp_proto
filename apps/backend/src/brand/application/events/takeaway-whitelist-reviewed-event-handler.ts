import {
  BrandBranchTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { TakeawayWhitelistReviewedPayload } from '@/brand/domain/brand-events';
import type { TakeawayWhitelistEntry } from '@/brand/domain/location-privacy';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting TakeawayWhitelistReviewed onto BrandBranchTable
export class TakeawayWhitelistReviewedEventHandler
  implements EventHandler<TakeawayWhitelistReviewedPayload>
{
  public static readonly CONSUMER_NAME = 'TakeawayWhitelistReviewedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<TakeawayWhitelistReviewedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const bCols = BrandBranchTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      TakeawayWhitelistReviewedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: TakeawayWhitelistReviewedEventHandler.CONSUMER_NAME,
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

      const row = await tx.queryOne(
        sqlSelect(BrandBranchTable)
          .select([
            bCols.approvedTakeawayUserIds,
          ])
          .whereEq(bCols.id, p.branchId)
          .activeOnly()
          .compile(),
      );
      if (!row) return;

      const current: TakeawayWhitelistEntry[] = Array.isArray(row.approvedTakeawayUserIds)
        ? (row.approvedTakeawayUserIds as unknown as TakeawayWhitelistEntry[])
        : [];
      const next = current.filter((entry) => entry.userId !== p.customerUserId);
      next.push({
        userId: p.customerUserId,
        status: p.decision,
      });

      await tx.execute(
        sqlUpdate(BrandBranchTable)
          .set({
            approvedTakeawayUserIds: JSON.stringify(next) as unknown as Record<string, unknown>,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(bCols.id, p.branchId)
          .whereNull(bCols.deletedAt)
          .compile(),
      );
    });
  }
}
