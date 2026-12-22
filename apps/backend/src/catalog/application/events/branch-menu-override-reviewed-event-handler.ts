import * as crypto from 'node:crypto';
import {
  BranchMenuOverrideTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { BranchMenuOverrideReviewedPayload } from '@/catalog/domain/catalog-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting BranchMenuOverrideReviewed onto BranchMenuOverrideTable
export class BranchMenuOverrideReviewedEventHandler
  implements EventHandler<BranchMenuOverrideReviewedPayload>
{
  public static readonly CONSUMER_NAME = 'BranchMenuOverrideReviewedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus?: EventBus;

  constructor(uow: UnitOfWork, eventBus?: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BranchMenuOverrideReviewedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const oCols = BranchMenuOverrideTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BranchMenuOverrideReviewedEventHandler.CONSUMER_NAME,
    );

    const applied = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchMenuOverrideReviewedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return false;

      await tx.execute(
        sqlUpdate(BranchMenuOverrideTable)
          .set({
            priceOverride: p.priceOverride,
            pendingPriceOverride: null,
            approvalStatus: p.approvalStatus,
            reviewedByStaffId: actorId,
            reviewNote: p.reviewNote,
          })
          .withAuditBump(actorId)
          .whereEq(oCols.id, p.overrideRowId)
          .whereNull(oCols.deletedAt)
          .compile(),
      );
      return true;
    });

    if (applied && this.eventBus) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.branchId,
          aggregateType: 'BranchCatalogProjection',
          eventType: 'BranchMenuUpdated',
          version: 1,
          occurredAt: new Date(),
          payload: {
            branchId: p.branchId,
            brandId: p.brandId,
            reason: 'BranchMenuOverrideReviewed',
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
