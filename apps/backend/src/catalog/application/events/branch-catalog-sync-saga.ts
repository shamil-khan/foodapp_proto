import * as crypto from 'node:crypto';
import {
  type DbExecutor,
  ProcessedEventTable,
  type redisClient,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BranchCatalogUpdatedEvent,
  BranchCreatedCatalogEvent,
  BranchSettingsUpdatedCatalogEvent,
  BrandCatalogUpdatedEvent,
  CatalogSelectionMode,
} from '@/catalog/domain/catalog-events';
import type { CatalogSnapshotRepository } from '@/catalog/infrastructure/catalog-snapshot-repository';
import type { EventBus } from '@/core/application/event-bus';
import { consumerScopedEventId } from '@/core/domain/domain-event';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';

type RedisClientType = typeof redisClient;

interface BranchCatalogSyncState extends Record<string, unknown> {
  branchId: string;
  brandId: string;
  lastSyncedVersionHash?: string;
}

// Rebuilds branch menu read-model projections & warms Redis cache on catalog or branch mutations
export class BranchCatalogSyncSaga {
  private static readonly SAGA_TYPE = 'BranchCatalogSyncSaga';
  public static readonly CONSUMER_NAME = 'BranchCatalogSyncSaga';
  private readonly log = new AppLogger('catalog-sync-saga');
  private readonly uow: UnitOfWork;
  private readonly snapshotRepo: CatalogSnapshotRepository;
  private readonly redis: RedisClientType;
  private readonly sagaRepo: PgSagaRepository;
  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    snapshotRepo: CatalogSnapshotRepository,
    redis: RedisClientType,
    sagaRepo: PgSagaRepository,
    eventBus: EventBus,
  ) {
    this.uow = uow;
    this.snapshotRepo = snapshotRepo;
    this.redis = redis;
    this.sagaRepo = sagaRepo;
    this.eventBus = eventBus;
  }

  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const scopedId = consumerScopedEventId(eventId, BranchCatalogSyncSaga.CONSUMER_NAME);
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId: scopedId,
        consumerName: BranchCatalogSyncSaga.CONSUMER_NAME,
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

  async onBranchProvisioned(event: BranchCreatedCatalogEvent): Promise<void> {
    const { branchId, brandId, brandType } = event.payload;
    const selectionMode: CatalogSelectionMode =
      brandType === 'MULTI_BRANCH' ? 'OPT_IN_ONLY' : 'OPT_OUT_DEFAULT';

    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return;

      await this.snapshotRepo.ensureBranchProjection(
        {
          branchId,
          brandId,
          catalogSelectionMode: selectionMode,
          actorId: event.metadata.actorId,
        },
        tx,
      );
    });

    await this.syncBranchSnapshot({
      eventId: `${event.eventId}:initial-sync`,
      branchId,
      brandId,
      actorId: event.metadata.actorId,
      reason: 'BranchProvisioned',
    });
  }

  async onBranchSettingsUpdated(event: BranchSettingsUpdatedCatalogEvent): Promise<void> {
    const { branchId, brandId, catalogSelectionMode } = event.payload;
    if (!catalogSelectionMode) return;

    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return;

      await this.snapshotRepo.updateBranchProjectionSelectionMode(
        {
          branchId,
          catalogSelectionMode,
          actorId: event.metadata.actorId,
        },
        tx,
      );
    });

    await this.syncBranchSnapshot({
      eventId: `${event.eventId}:settings-sync`,
      branchId,
      brandId,
      actorId: event.metadata.actorId,
      reason: 'BranchSettingsUpdated',
    });
  }

  async onBrandMenuUpdated(event: BrandCatalogUpdatedEvent): Promise<void> {
    const branchIds = await this.snapshotRepo.listActiveBranchIdsForBrand(event.payload.brandId);
    if (branchIds.length === 0) return;

    await this.eventBus.publish(
      branchIds.map((branchId) => ({
        eventId: crypto.randomUUID(),
        aggregateId: branchId,
        aggregateType: 'BranchCatalogProjection',
        eventType: 'BranchCatalogUpdated',
        version: 1,
        occurredAt: new Date(),
        payload: {
          branchId,
          brandId: event.payload.brandId,
          reason: 'BrandCatalogUpdated',
        },
        metadata: event.metadata,
      })),
    );
  }

  async onBranchMenuUpdated(event: BranchCatalogUpdatedEvent): Promise<void> {
    await this.syncBranchSnapshot({
      eventId: event.eventId,
      branchId: event.payload.branchId,
      brandId: event.payload.brandId,
      actorId: event.metadata.actorId,
      reason: event.payload.reason,
    });
  }

  private async syncBranchSnapshot(params: {
    readonly eventId: string;
    readonly branchId: string;
    readonly brandId: string;
    readonly actorId: string;
    readonly reason: string;
  }): Promise<void> {
    const snapshot = await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(params.eventId, tx))) return null;

      const saga = await this.sagaRepo.findOrCreate<BranchCatalogSyncState>(
        BranchCatalogSyncSaga.SAGA_TYPE,
        params.branchId,
        'REBUILD_BRANCH_MENU_SNAPSHOT',
        {
          branchId: params.branchId,
          brandId: params.brandId,
        },
        params.actorId,
        tx,
      );

      const rebuilt = await this.snapshotRepo.rebuildAndPersistSnapshot(
        params.branchId,
        params.actorId,
        tx,
      );

      const nextState: BranchCatalogSyncState = {
        branchId: params.branchId,
        brandId: params.brandId,
        lastSyncedVersionHash: rebuilt?.versionHash,
      };
      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPLETED',
        'COMPLETED',
        nextState,
        params.actorId,
        null,
        tx,
      );

      return rebuilt;
    });

    if (!snapshot) return;

    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
    await this.redis.set(`menu:branch:${params.branchId}`, JSON.stringify(snapshot), {
      EX: 3600,
    });

    this.log
      .info`Synced menu snapshot for branch=${params.branchId} (${params.reason}) hash=${snapshot.versionHash}`;
  }
}
