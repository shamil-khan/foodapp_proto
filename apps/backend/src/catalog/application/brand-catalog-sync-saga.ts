import * as crypto from 'node:crypto';
import {
  type DbExecutor,
  ProcessedEventTable,
  type redisClient,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BranchCreatedCatalogEvent,
  BranchMenuUpdatedEvent,
  BranchMenuUpdatedPayload,
  BranchSettingsUpdatedCatalogEvent,
  BrandMenuUpdatedEvent,
} from '@/catalog/domain/catalog-events';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { EventBus } from '@/core/application/event-bus';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';

type RedisClientType = typeof redisClient;

/**
 * Coordinates asynchronous MenuSnapshot compilation & Redis cache invalidation
 * across single-branch and brand-wide catalog changes using durable Saga state.
 */
export class BranchCatalogSyncSaga {
  private static readonly SAGA_TYPE = 'BranchCatalogSnapshotSyncSaga';
  private readonly log = new AppLogger('branch-catalog-sync-saga');
  private readonly uow: UnitOfWork;
  private readonly catalogRepo: CatalogRepository;
  private readonly redis: RedisClientType;
  private readonly sagaRepo: PgSagaRepository;
  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    catalogRepo: CatalogRepository,
    redis: RedisClientType,
    sagaRepo: PgSagaRepository,
    eventBus: EventBus,
  ) {
    this.uow = uow;
    this.catalogRepo = catalogRepo;
    this.redis = redis;
    this.sagaRepo = sagaRepo;
    this.eventBus = eventBus;
  }

  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId,
        consumerName: 'BranchCatalogSyncSaga',
      })
      .onConflictDoNothing([
        pCols.eventId,
      ])
      .returning([
        pCols.eventId,
      ])
      .compile();

    const row = await tx.queryOne(ins);
    return Boolean(row);
  }

  private async refreshBranchSnapshot(
    branchId: string,
    actorId: string,
    eventId: string,
    preWrite?: (tx: DbExecutor) => Promise<void>,
  ): Promise<void> {
    const snapshot = await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(eventId, tx))) return null;

      if (preWrite) {
        await preWrite(tx);
      }

      const saga = await this.sagaRepo.findOrCreate(
        BranchCatalogSyncSaga.SAGA_TYPE,
        eventId,
        'REBUILDING_SNAPSHOT',
        {
          branchId,
        },
        actorId,
        tx,
      );
      if (saga.status === 'COMPLETED') return null;

      const built = await this.catalogRepo.rebuildAndPersistSnapshot(branchId, actorId, tx);

      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPLETED',
        'COMPLETED',
        {
          branchId,
        },
        actorId,
        null,
        tx,
      );
      return built;
    });

    if (snapshot) {
      if (!this.redis.isOpen) {
        await this.redis.connect();
      }
      await this.redis.set(`menu:snapshot:${branchId}`, JSON.stringify(snapshot), {
        EX: 3600,
      });
      this.log
        .info`Refreshed Redis & JSONB MenuSnapshot (${snapshot.versionHash}) for branch ${branchId}`;
    }
  }

  /**
   * Fans out a brand-level catalog update into explicit per-branch BranchMenuUpdated
   * domain events so every branch snapshot rebuilds with its own correlation eventId.
   */
  private async dispatchBranchMenuUpdatesForBrand(event: BrandMenuUpdatedEvent): Promise<void> {
    const claimed = await this.uow.transaction((tx) => this.claimEventOnce(event.eventId, tx));
    if (!claimed) return;

    const brandId = event.payload.brandId ?? event.aggregateId;
    const branchIds = await this.catalogRepo.listActiveBranchIdsForBrand(brandId);
    if (branchIds.length === 0) return;

    const now = new Date();
    const branchEvents: BranchMenuUpdatedEvent[] = branchIds.map((branchId) => ({
      eventId: crypto.randomUUID(),
      aggregateId: branchId,
      aggregateType: 'BranchCatalog',
      eventType: 'BranchMenuUpdated',
      version: 1,
      occurredAt: now,
      payload: {
        branchId,
        brandId,
        causationEventId: event.eventId,
      } satisfies BranchMenuUpdatedPayload,
      metadata: event.metadata,
    }));

    await this.eventBus.publish(branchEvents);
  }

  public register(eventBus: EventBus): void {
    eventBus.subscribe('BranchCreated', async (rawEvent) => {
      const event = rawEvent as BranchCreatedCatalogEvent;
      const p = event.payload;

      await this.refreshBranchSnapshot(
        p.branchId,
        event.metadata.actorId,
        event.eventId,
        async (tx) => {
          await this.catalogRepo.ensureBranchProjection(p, event.metadata.actorId, tx);
        },
      );
    });

    eventBus.subscribe('BranchSettingsUpdated', async (rawEvent) => {
      const event = rawEvent as BranchSettingsUpdatedCatalogEvent;
      const p = event.payload;
      if (!p.menuSelectionMode) return;
      const nextMode = p.menuSelectionMode;

      await this.refreshBranchSnapshot(
        p.branchId,
        event.metadata.actorId,
        event.eventId,
        async (tx) => {
          await this.catalogRepo.updateBranchProjectionSelectionMode(
            p.branchId,
            nextMode,
            event.metadata.actorId,
            tx,
          );
        },
      );
    });

    eventBus.subscribe('BranchMenuUpdated', async (rawEvent) => {
      const event = rawEvent as BranchMenuUpdatedEvent;
      await this.refreshBranchSnapshot(
        event.payload.branchId ?? event.aggregateId,
        event.metadata.actorId,
        event.eventId,
      );
    });

    eventBus.subscribe('BrandMenuUpdated', async (rawEvent) => {
      await this.dispatchBranchMenuUpdatesForBrand(rawEvent as BrandMenuUpdatedEvent);
    });
  }
}
