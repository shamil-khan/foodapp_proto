import {
  BrandBranchTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { BranchSettingsUpdatedPayload } from '@/brand/domain/brand-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting BranchSettingsUpdated onto BrandBranchTable
export class BranchSettingsUpdatedEventHandler
  implements EventHandler<BranchSettingsUpdatedPayload>
{
  public static readonly CONSUMER_NAME = 'BranchSettingsUpdatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<BranchSettingsUpdatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const bCols = BrandBranchTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BranchSettingsUpdatedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchSettingsUpdatedEventHandler.CONSUMER_NAME,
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
        sqlUpdate(BrandBranchTable)
          .set({
            county: p.county,
            servesOnline: p.servesOnline,
            supportsDineIn: p.supportsDineIn,
            supportsTakeaway: p.supportsTakeaway,
            supportsPlatformDelivery: p.supportsPlatformDelivery,
            homePickupPrivacyMode: p.homePickupPrivacyMode,
            dropPointConfig:
              p.dropPointConfig !== undefined
                ? (p.dropPointConfig as unknown as Record<string, unknown>)
                : undefined,
            catalogSelectionMode: p.catalogSelectionMode,
            scheduleConfig: p.scheduleConfig,
            contactPersonName: p.contactPersonName,
            contactPersonPhone: p.contactPersonPhone,
            contactPersonEmail: p.contactPersonEmail,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(bCols.id, p.branchId)
          .whereNull(bCols.deletedAt)
          .compile(),
      );
    });
  }
}
