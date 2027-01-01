import {
  BrandTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { BrandSettingsUpdatedPayload } from '@/brand/domain/brand-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model projector syncing BrandTable.enableCustomerDiscounts on BrandSettingsUpdated
export class BrandSettingsUpdatedEventHandler implements EventHandler<BrandSettingsUpdatedPayload> {
  public static readonly CONSUMER_NAME = 'BrandSettingsUpdatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<BrandSettingsUpdatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const rCols = BrandTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandSettingsUpdatedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandSettingsUpdatedEventHandler.CONSUMER_NAME,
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
        sqlUpdate(BrandTable)
          .set({
            enableCustomerDiscounts: p.enableCustomerDiscounts,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(rCols.id, p.brandId)
          .whereNull(rCols.deletedAt)
          .compile(),
      );
    });
  }
}
