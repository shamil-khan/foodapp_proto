import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandLayoutTable,
  BrandTable,
  type DbExecutor,
  PaymentConfigTable,
  ProcessedEventTable,
  sqlDelete,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BrandCatalogInitializedPayload,
  BrandOnboardingCompensationPayload,
  BrandOnboardingStepFailedPayload,
  BrandOwnerBootstrappedPayload,
  BrandRegisteredPayload,
} from '@/brand/domain/brand-events';
import type { EventBus } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';

interface BrandOnboardingSagaState extends Record<string, unknown> {
  brandId: string;
  branchId: string;
  ownerStaffId: string;
  iamBootstrapped: boolean;
  catalogInitialized: boolean;
}

// Coordinates BrandRegistered -> IAM bootstrap + Catalog initialization with compensating rollback
export class BrandOnboardingSaga {
  private static readonly SAGA_TYPE = 'BrandOnboardingCoordinationSaga';
  public static readonly CONSUMER_NAME = 'BrandOnboardingSaga';
  private readonly log = new AppLogger('brand-onboarding-saga');
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly sagaRepo: PgSagaRepository;

  constructor(uow: UnitOfWork, eventBus: EventBus, sagaRepo: PgSagaRepository) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.sagaRepo = sagaRepo;
  }

  // Claims a consumer-scoped event ID inside the active transaction for at-most-once delivery
  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(eventId, BrandOnboardingSaga.CONSUMER_NAME);
    const row = await tx.queryOne(
      sqlInsert(ProcessedEventTable)
        .values({
          eventId: claimId,
          consumerName: BrandOnboardingSaga.CONSUMER_NAME,
        })
        .onConflictDoNothing([
          pCols.eventId,
        ])
        .returning([
          pCols.eventId,
        ])
        .compile(),
    );
    return Boolean(row);
  }

  async onBrandRegistered(event: DomainEvent<BrandRegisteredPayload>): Promise<void> {
    const p = event.payload;
    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return;

      await this.sagaRepo.findOrCreate<BrandOnboardingSagaState>(
        BrandOnboardingSaga.SAGA_TYPE,
        p.brandId,
        'AWAITING_IAM_AND_CATALOG_BOOTSTRAP',
        {
          brandId: p.brandId,
          branchId: p.branchId,
          ownerStaffId: p.ownerStaffId,
          iamBootstrapped: false,
          catalogInitialized: false,
        },
        event.metadata.actorId,
        tx,
      );
    });
  }

  async onBrandOwnerBootstrapped(event: DomainEvent<BrandOwnerBootstrappedPayload>): Promise<void> {
    const p = event.payload;
    await this.markStepDone(event.eventId, p.brandId, 'iamBootstrapped', event.metadata.actorId);
  }

  async onBrandCatalogInitialized(
    event: DomainEvent<BrandCatalogInitializedPayload>,
  ): Promise<void> {
    const p = event.payload;
    await this.markStepDone(event.eventId, p.brandId, 'catalogInitialized', event.metadata.actorId);
  }

  async onBrandOnboardingStepFailed(
    event: DomainEvent<BrandOnboardingStepFailedPayload>,
  ): Promise<void> {
    const p = event.payload;
    await this.compensateFailure(
      event.eventId,
      p,
      event.metadata.actorId,
      event.metadata.requestId,
    );
  }

  // Advances parallel bootstrap flags inside a single transaction and marks saga COMPLETED when both finish
  private async markStepDone(
    eventId: string,
    brandId: string,
    field: 'iamBootstrapped' | 'catalogInitialized',
    actorId: string,
  ): Promise<void> {
    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(eventId, tx))) return;

      const saga = await this.sagaRepo.findOrCreate<BrandOnboardingSagaState>(
        BrandOnboardingSaga.SAGA_TYPE,
        brandId,
        'AWAITING_IAM_AND_CATALOG_BOOTSTRAP',
        {
          brandId,
          branchId: '',
          ownerStaffId: '',
          iamBootstrapped: false,
          catalogInitialized: false,
        },
        actorId,
        tx,
      );
      if (saga.status === 'COMPLETED' || saga.status === 'FAILED') return;
      const prev = saga.statePayload;
      const nextState: BrandOnboardingSagaState = {
        brandId: prev.brandId,
        branchId: prev.branchId,
        ownerStaffId: prev.ownerStaffId,
        iamBootstrapped: field === 'iamBootstrapped' ? true : prev.iamBootstrapped,
        catalogInitialized: field === 'catalogInitialized' ? true : prev.catalogInitialized,
      };
      const isComplete = nextState.iamBootstrapped && nextState.catalogInitialized;
      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        isComplete ? 'COMPLETED' : 'PARTIAL_BOOTSTRAP_DONE',
        isComplete ? 'COMPLETED' : 'RUNNING',
        nextState,
        actorId,
        null,
        tx,
      );
    });
  }

  // Deletes partially created brand records if downstream bootstrap fails using type-safe sqlDelete
  private async purgeBrandTables(tx: DbExecutor, brandId: string): Promise<void> {
    await tx.execute(
      sqlDelete(PaymentConfigTable).whereEq(PaymentConfigTable.cols.brandId, brandId).compile(),
    );
    await tx.execute(
      sqlDelete(BrandLayoutTable).whereEq(BrandLayoutTable.cols.brandId, brandId).compile(),
    );
    await tx.execute(
      sqlDelete(BrandBranchTable).whereEq(BrandBranchTable.cols.brandId, brandId).compile(),
    );
    await tx.execute(sqlDelete(BrandTable).whereEq(BrandTable.cols.id, brandId).compile());
  }

  // Publishes compensation event for IAM/Catalog and purges brand rows atomically
  private async compensateFailure(
    eventId: string,
    failed: BrandOnboardingStepFailedPayload,
    actorId: string,
    requestId?: string,
  ): Promise<void> {
    const claimed = await this.uow.transaction((tx) => this.claimEventOnce(eventId, tx));
    if (!claimed) return;

    const saga = await this.sagaRepo.findOrCreate<BrandOnboardingSagaState>(
      BrandOnboardingSaga.SAGA_TYPE,
      failed.brandId,
      'COMPENSATING',
      {
        brandId: failed.brandId,
        branchId: failed.branchId,
        ownerStaffId: failed.ownerStaffId,
        iamBootstrapped: false,
        catalogInitialized: false,
      },
      actorId,
    );

    await this.eventBus.publish([
      {
        eventId: crypto.randomUUID(),
        aggregateId: failed.brandId,
        aggregateType: 'BrandOnboardingSaga',
        eventType: 'BrandOnboardingCompensationRequested',
        version: 1,
        occurredAt: new Date(),
        payload: {
          brandId: failed.brandId,
          branchId: failed.branchId,
          ownerStaffId: failed.ownerStaffId,
          reason: failed.reason,
        } satisfies BrandOnboardingCompensationPayload,
        metadata: {
          requestId,
          actorId,
          brandId: failed.brandId,
        },
      },
    ]);

    await this.uow.transaction(async (tx) => {
      await this.purgeBrandTables(tx, failed.brandId);
      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPENSATED',
        'FAILED',
        saga.statePayload,
        actorId,
        `${failed.failedStep}: ${failed.reason}`,
        tx,
      );
    });

    this.log.error`Rolled back brand onboarding for ${failed.brandId}: ${failed.reason}`;
  }
}
