import {
  BrandBranchTable,
  BrandTable,
  CatalogBranchProjectionTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BranchDeactivatedPayload,
  BranchRelocatedPayload,
  BrandRecoveryKeyRotatedPayload,
} from '@/brand/domain/brand-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model projector updating BrandBranchTable & CatalogBranchProjectionTable on BranchRelocated
export class BranchRelocatedEventHandler implements EventHandler<BranchRelocatedPayload> {
  public static readonly CONSUMER_NAME = 'BranchRelocatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<BranchRelocatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const bCols = BrandBranchTable.cols;
    const cCols = CatalogBranchProjectionTable.cols;
    const claimId = consumerScopedEventId(event.eventId, BranchRelocatedEventHandler.CONSUMER_NAME);

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchRelocatedEventHandler.CONSUMER_NAME,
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
            city: p.city,
            cityKey: p.cityKey,
            county: p.county,
            postcodeSector: p.postcodeSector,
            streetAddress: p.streetAddress,
            areaLocality: p.areaLocality,
            latitude: p.latitude,
            longitude: p.longitude,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(bCols.id, p.branchId)
          .whereNull(bCols.deletedAt)
          .compile(),
      );

      await tx.execute(
        sqlUpdate(CatalogBranchProjectionTable)
          .set({
            postcodeSector: p.postcodeSector,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(cCols.branchId, p.branchId)
          .whereNull(cCols.deletedAt)
          .compile(),
      );
    });
  }
}

// Idempotent read-model projector soft-deleting BrandBranchTable & CatalogBranchProjectionTable on BranchDeactivated
export class BranchDeactivatedEventHandler implements EventHandler<BranchDeactivatedPayload> {
  public static readonly CONSUMER_NAME = 'BranchDeactivatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<BranchDeactivatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const bCols = BrandBranchTable.cols;
    const cCols = CatalogBranchProjectionTable.cols;
    const now = new Date(p.deactivatedAt);
    const claimId = consumerScopedEventId(
      event.eventId,
      BranchDeactivatedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BranchDeactivatedEventHandler.CONSUMER_NAME,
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
            isActive: false,
            operationalStatus: 'CLOSED',
            deletedAt: now,
            deletedBy: event.metadata.actorId,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(bCols.id, p.branchId)
          .whereNull(bCols.deletedAt)
          .compile(),
      );

      await tx.execute(
        sqlUpdate(CatalogBranchProjectionTable)
          .set({
            deletedAt: now,
            deletedBy: event.metadata.actorId,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(cCols.branchId, p.branchId)
          .whereNull(cCols.deletedAt)
          .compile(),
      );
    });
  }
}

// Idempotent read-model projector updating BrandTable recovery keypair columns on BrandRecoveryKeyRotated
export class BrandRecoveryKeyRotatedEventHandler
  implements EventHandler<BrandRecoveryKeyRotatedPayload>
{
  public static readonly CONSUMER_NAME = 'BrandRecoveryKeyRotatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<BrandRecoveryKeyRotatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const rCols = BrandTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandRecoveryKeyRotatedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandRecoveryKeyRotatedEventHandler.CONSUMER_NAME,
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
            recoveryPublicKey: p.recoveryPublicKey,
            recoveryPrivateKeyEncrypted: p.recoveryPrivateKeyEncrypted,
            recoveryKeyVersion: p.recoveryKeyVersion,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(rCols.id, p.brandId)
          .whereNull(rCols.deletedAt)
          .compile(),
      );
    });
  }
}
