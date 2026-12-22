import {
  BrandBranchTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { BranchStatusUpdatedPayload } from '@/brand/domain/brand-events';
import type { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting BranchStatusUpdated onto BrandBranchTable & Redis cache
export class BranchStatusUpdatedEventHandler implements EventHandler<BranchStatusUpdatedPayload> {
  public static readonly CONSUMER_NAME = 'BranchStatusUpdatedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly statusCache: BranchStatusCache;

  constructor(uow: UnitOfWork, statusCache: BranchStatusCache) {
    this.uow = uow;
    this.statusCache = statusCache;
  }

  async execute(event: DomainEvent<BranchStatusUpdatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const bCols = BrandBranchTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BranchStatusUpdatedEventHandler.CONSUMER_NAME,
    );

    const updated = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchStatusUpdatedEventHandler.CONSUMER_NAME,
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
        sqlUpdate(BrandBranchTable)
          .set({
            operationalStatus: p.operationalStatus,
            statusLockedUntil: p.statusLockedUntil ? new Date(p.statusLockedUntil) : null,
            statusReason: p.statusReason,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(bCols.id, p.branchId)
          .whereNull(bCols.deletedAt)
          .compile(),
      );
      return true;
    });

    if (updated) {
      await this.statusCache.setStatus({
        branchId: p.branchId,
        operationalStatus: p.operationalStatus,
        statusLockedUntil: p.statusLockedUntil,
        statusReason: p.statusReason,
      });
    }
  }
}
