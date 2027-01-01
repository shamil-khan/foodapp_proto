import * as crypto from 'node:crypto';
import { BrandBranchTable, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { BranchCreatedPayload, BranchProvisionedPayload } from '@/brand/domain/brand-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting BranchCreated and emitting BranchProvisioned post-commit
export class BranchCreatedEventHandler implements EventHandler<BranchCreatedPayload> {
  public static readonly CONSUMER_NAME = 'BranchCreatedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BranchCreatedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, BranchCreatedEventHandler.CONSUMER_NAME);

    const created = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchCreatedEventHandler.CONSUMER_NAME,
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
        sqlInsert(BrandBranchTable)
          .values({
            id: p.branchId,
            brandId: p.brandId,
            name: p.branchName,
            branchKey: p.branchKey,
            city: p.city,
            cityKey: p.cityKey,
            county: p.county,
            servesOnline: p.servesOnline,
            brandType: p.brandType,
            postcodeSector: p.postcodeSector,
            streetAddress: p.streetAddress,
            areaLocality: p.areaLocality,
            latitude: p.latitude,
            longitude: p.longitude,
            contactPersonName: p.contactPersonName,
            contactPersonPhone: p.contactPersonPhone,
            contactPersonEmail: p.contactPersonEmail,
            supportsDineIn: p.supportsDineIn,
            supportsTakeaway: p.supportsTakeaway,
            supportsPlatformDelivery: p.supportsPlatformDelivery,
            catalogSelectionMode: p.catalogSelectionMode,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );

      return true;
    });

    if (created) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.branchId,
          aggregateType: 'BranchAggregate',
          eventType: 'BranchProvisioned',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            brandName: p.brandName,
            brandType: p.brandType,
            countryCode: p.countryCode,
            currencyCode: p.currencyCode,
            branchId: p.branchId,
            branchName: p.branchName,
            postcodeSector: p.postcodeSector,
            catalogSelectionMode: p.catalogSelectionMode,
          } satisfies BranchProvisionedPayload,
          metadata: event.metadata,
        },
      ]);
    }
  }
}
