import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandLayoutTable,
  BrandTable,
  type DbExecutor,
  ProcessedEventTable,
  sqlDelete,
  sqlInsert,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BillingBrandOnboardingCompletedPayload,
  BrandOnboardingCompensationPayload,
  BrandOnboardingStepFailedPayload,
  BrandRegisteredPayload,
  CatalogBrandOnboardingCompletedPayload,
  IamBrandOnboardingCompletedPayload,
} from '@/brand/domain/brand-events';
import type { EventBus } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';

type OnboardingStepField = 'iamCompleted' | 'catalogCompleted' | 'billingCompleted';

interface BrandOnboardingSagaState extends Record<string, unknown> {
  brandId: string;
  branchId: string;
  ownerStaffId: string;
  iamCompleted: boolean;
  catalogCompleted: boolean;
  billingCompleted: boolean;
}

// Coordinates BrandRegistered -> IAM + Catalog + Billing onboarding with compensating rollback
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

  private buildInitialState(
    brandId: string,
    branchId: string,
    ownerStaffId: string,
  ): BrandOnboardingSagaState {
    return {
      brandId,
      branchId,
      ownerStaffId,
      iamCompleted: false,
      catalogCompleted: false,
      billingCompleted: false,
    };
  }

  private computeNextSagaState(
    prev: BrandOnboardingSagaState,
    field: OnboardingStepField,
  ): BrandOnboardingSagaState {
    return {
      brandId: prev.brandId,
      branchId: prev.branchId,
      ownerStaffId: prev.ownerStaffId,
      iamCompleted: field === 'iamCompleted' || prev.iamCompleted,
      catalogCompleted: field === 'catalogCompleted' || prev.catalogCompleted,
      billingCompleted: field === 'billingCompleted' || prev.billingCompleted,
    };
  }

  async onBrandRegistered(event: DomainEvent<BrandRegisteredPayload>): Promise<void> {
    const p = event.payload;
    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return;

      await this.sagaRepo.findOrCreate<BrandOnboardingSagaState>(
        BrandOnboardingSaga.SAGA_TYPE,
        p.brandId,
        'AWAITING_MODULE_ONBOARDING',
        this.buildInitialState(p.brandId, p.branchId, p.ownerStaffId),
        event.metadata.actorId,
        tx,
      );
    });
  }

  async onIamBrandOnboardingCompleted(
    event: DomainEvent<IamBrandOnboardingCompletedPayload>,
  ): Promise<void> {
    await this.markStepDone(
      event.eventId,
      event.payload.brandId,
      'iamCompleted',
      event.metadata.actorId,
    );
  }

  async onCatalogBrandOnboardingCompleted(
    event: DomainEvent<CatalogBrandOnboardingCompletedPayload>,
  ): Promise<void> {
    await this.markStepDone(
      event.eventId,
      event.payload.brandId,
      'catalogCompleted',
      event.metadata.actorId,
    );
  }

  async onBillingBrandOnboardingCompleted(
    event: DomainEvent<BillingBrandOnboardingCompletedPayload>,
  ): Promise<void> {
    await this.markStepDone(
      event.eventId,
      event.payload.brandId,
      'billingCompleted',
      event.metadata.actorId,
    );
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

  // Records each module onboarding completion as an immutable step row and marks saga COMPLETED once all 3 finish
  private async markStepDone(
    eventId: string,
    brandId: string,
    field: OnboardingStepField,
    actorId: string,
  ): Promise<void> {
    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(eventId, tx))) return;

      const saga = await this.sagaRepo.findOrCreate<BrandOnboardingSagaState>(
        BrandOnboardingSaga.SAGA_TYPE,
        brandId,
        'AWAITING_MODULE_ONBOARDING',
        this.buildInitialState(brandId, '', ''),
        actorId,
        tx,
      );
      if (saga.status === 'COMPLETED' || saga.status === 'FAILED') return;

      const pCols = ProcessedEventTable.cols;
      const stepConsumer = `${BrandOnboardingSaga.CONSUMER_NAME}:${brandId}`;
      const stepClaimId = consumerScopedEventId(
        brandId,
        `${BrandOnboardingSaga.CONSUMER_NAME}:${field}`,
      );
      await tx.execute(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: stepClaimId,
            consumerName: stepConsumer,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .compile(),
      );

      const completedStepRows = await tx.queryMany(
        sqlSelect(ProcessedEventTable)
          .select([
            pCols.eventId,
          ])
          .whereEq(pCols.consumerName, stepConsumer)
          .compile(),
      );
      const isComplete = completedStepRows.length >= 3;
      const nextState = this.computeNextSagaState(saga.statePayload, field);

      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        isComplete ? 'COMPLETED' : 'PARTIAL_ONBOARDING_DONE',
        isComplete ? 'COMPLETED' : 'RUNNING',
        nextState,
        actorId,
        null,
        tx,
      );
    });
  }

  // Deletes partially created brand records if downstream onboarding fails using type-safe sqlDelete
  private async purgeBrandTables(tx: DbExecutor, brandId: string): Promise<void> {
    await tx.execute(
      sqlDelete(BrandLayoutTable).whereEq(BrandLayoutTable.cols.brandId, brandId).compile(),
    );
    await tx.execute(
      sqlDelete(BrandBranchTable).whereEq(BrandBranchTable.cols.brandId, brandId).compile(),
    );
    await tx.execute(sqlDelete(BrandTable).whereEq(BrandTable.cols.id, brandId).compile());
  }

  // Publishes compensation event for IAM/Catalog/Billing and purges brand rows atomically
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
      this.buildInitialState(failed.brandId, failed.branchId, failed.ownerStaffId),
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
