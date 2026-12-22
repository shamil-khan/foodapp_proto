import {
  CustomerFavoriteTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { CustomerFavoriteToggledPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler toggling CustomerFavoriteTable rows on CustomerFavoriteToggled
export class CustomerFavoriteToggledEventHandler
  implements EventHandler<CustomerFavoriteToggledPayload>
{
  public static readonly CONSUMER_NAME = 'CustomerFavoriteToggledEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<CustomerFavoriteToggledPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const fCols = CustomerFavoriteTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      CustomerFavoriteToggledEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: CustomerFavoriteToggledEventHandler.CONSUMER_NAME,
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

      const existing = await tx.queryOne(
        sqlSelect(CustomerFavoriteTable)
          .select([
            fCols.id,
          ])
          .whereEq(fCols.userId, p.userId)
          .whereEq(fCols.targetType, p.targetType)
          .whereEq(fCols.targetId, p.targetId)
          .activeOnly()
          .compile(),
      );

      if (existing) {
        if (p.removeIfExists) {
          await tx.execute(
            sqlSoftDelete(CustomerFavoriteTable, existing.id, event.metadata.actorId),
          );
        }
        return;
      }

      await tx.execute(
        sqlInsert(CustomerFavoriteTable)
          .values({
            userId: p.userId,
            targetType: p.targetType,
            targetId: p.targetId,
            titleSnapshot: p.titleSnapshot,
            subtitleSnapshot: p.subtitleSnapshot,
            imageUrlSnapshot: p.imageUrlSnapshot,
            brandHandle: p.brandHandle,
            branchId: p.branchId,
            cityKey: p.cityKey,
            branchKey: p.branchKey,
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );
    });
  }
}
