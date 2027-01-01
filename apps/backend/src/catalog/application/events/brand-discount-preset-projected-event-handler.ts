import {
  BrandDiscountPresetTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BrandDiscountPresetCreatedPayload,
  BrandDiscountPresetDeletedPayload,
  BrandDiscountPresetUpdatedPayload,
} from '@/catalog/domain/catalog-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

type DiscountPresetLifecyclePayload =
  | BrandDiscountPresetCreatedPayload
  | BrandDiscountPresetUpdatedPayload
  | BrandDiscountPresetDeletedPayload;

// Idempotent read-model projector syncing BrandDiscountPresetTable on preset lifecycle events
export class BrandDiscountPresetProjectedEventHandler
  implements EventHandler<DiscountPresetLifecyclePayload>
{
  public static readonly CONSUMER_NAME = 'BrandDiscountPresetProjectedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<DiscountPresetLifecyclePayload>): Promise<void> {
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const dCols = BrandDiscountPresetTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandDiscountPresetProjectedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandDiscountPresetProjectedEventHandler.CONSUMER_NAME,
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

      if (event.eventType === 'BrandDiscountPresetCreated') {
        const p = event.payload as BrandDiscountPresetCreatedPayload;
        await tx.execute(
          sqlInsert(BrandDiscountPresetTable)
            .values({
              id: p.presetId,
              brandId: p.brandId,
              label: p.label,
              discountType: p.discountType,
              discountValue: p.discountValue,
              isActive: true,
              sortOrder: p.sortOrder,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
      } else if (event.eventType === 'BrandDiscountPresetUpdated') {
        const p = event.payload as BrandDiscountPresetUpdatedPayload;
        await tx.execute(
          sqlUpdate(BrandDiscountPresetTable)
            .set({
              label: p.label,
              discountType: p.discountType,
              discountValue: p.discountValue,
              isActive: p.isActive,
              sortOrder: p.sortOrder,
            })
            .withAuditBump(actorId)
            .whereEq(dCols.id, p.presetId)
            .whereNull(dCols.deletedAt)
            .compile(),
        );
      } else if (event.eventType === 'BrandDiscountPresetDeleted') {
        const p = event.payload as BrandDiscountPresetDeletedPayload;
        await tx.execute(sqlSoftDelete(BrandDiscountPresetTable, p.presetId, actorId));
      }
    });
  }
}
