import * as crypto from 'node:crypto';
import {
  BranchMenuOverrideTable,
  type DbExecutor,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { BranchMenuOverrideUpsertedPayload } from '@/catalog/domain/catalog-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting BranchMenuOverrideUpserted onto BranchMenuOverrideTable
export class BranchMenuOverrideUpsertedEventHandler
  implements EventHandler<BranchMenuOverrideUpsertedPayload>
{
  public static readonly CONSUMER_NAME = 'BranchMenuOverrideUpsertedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus?: EventBus;

  constructor(uow: UnitOfWork, eventBus?: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  private async upsertOverrideRow(
    tx: DbExecutor,
    p: BranchMenuOverrideUpsertedPayload,
    actorId: string,
  ): Promise<void> {
    const oCols = BranchMenuOverrideTable.cols;
    const existing = await tx.queryOne(
      sqlSelect(BranchMenuOverrideTable)
        .select([
          oCols.id,
        ])
        .whereEq(oCols.branchId, p.branchId)
        .whereEq(oCols.menuItemId, p.menuItemId)
        .activeOnly()
        .compile(),
    );

    const priceOverrideStr = p.priceOverride !== null ? p.priceOverride.toFixed(2) : null;
    const pendingPriceStr =
      p.pendingPriceOverride !== null ? p.pendingPriceOverride.toFixed(2) : null;

    if (existing) {
      await tx.execute(
        sqlUpdate(BranchMenuOverrideTable)
          .set({
            isIncluded: p.isIncluded,
            isAvailable: p.isAvailable,
            priceOverride: p.hasPriceChange ? priceOverrideStr : undefined,
            pendingPriceOverride: p.hasPriceChange ? pendingPriceStr : undefined,
            approvalStatus: p.hasPriceChange ? p.approvalStatus : undefined,
            requestedByStaffId: actorId,
          })
          .withAuditBump(actorId)
          .whereEq(oCols.id, existing.id)
          .whereNull(oCols.deletedAt)
          .compile(),
      );
      return;
    }

    await tx.execute(
      sqlInsert(BranchMenuOverrideTable)
        .values({
          branchId: p.branchId,
          menuItemId: p.menuItemId,
          isIncluded: p.isIncluded ?? p.defaultIncluded,
          isAvailable: p.isAvailable ?? true,
          priceOverride: priceOverrideStr,
          pendingPriceOverride: pendingPriceStr,
          approvalStatus: p.approvalStatus,
          requestedByStaffId: actorId,
          createdBy: actorId,
          updatedBy: actorId,
        })
        .compile(),
    );
  }

  async execute(event: DomainEvent<BranchMenuOverrideUpsertedPayload>): Promise<void> {
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BranchMenuOverrideUpsertedEventHandler.CONSUMER_NAME,
    );

    const applied = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchMenuOverrideUpsertedEventHandler.CONSUMER_NAME,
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

      await this.upsertOverrideRow(tx, event.payload, event.metadata.actorId);
      return true;
    });

    if (applied && this.eventBus) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: event.payload.branchId,
          aggregateType: 'BranchCatalogProjection',
          eventType: 'BranchMenuUpdated',
          version: 1,
          occurredAt: new Date(),
          payload: {
            branchId: event.payload.branchId,
            brandId: event.payload.brandId,
            reason: 'BranchMenuOverrideUpserted',
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
