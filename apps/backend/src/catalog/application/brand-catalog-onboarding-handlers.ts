import * as crypto from 'node:crypto';
import { type DbExecutor, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { EventBus } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import { AppLogger } from '@/logger';

interface BrandRegisteredCatalogPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly isMultiBranchEnterprise: boolean;
  readonly ownerStaffId: string;
}

interface CompensationCatalogPayload {
  readonly brandId: string;
  readonly branchId: string;
}

function consumerScopedEventId(eventId: string, consumerName: string): string {
  const hex = crypto.createHash('sha256').update(`${eventId}:${consumerName}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Coordinates Catalog bounded-context initialization when a new Brand registers,
 * delegating all persistence and compensating deletes to CatalogRepository.
 */
export class BrandCatalogOnboardingHandler {
  private readonly log = new AppLogger('catalog-brand-onboarding');
  private readonly uow: UnitOfWork;
  private readonly catalogRepo: CatalogRepository;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, catalogRepo: CatalogRepository, eventBus: EventBus) {
    this.uow = uow;
    this.catalogRepo = catalogRepo;
    this.eventBus = eventBus;
  }

  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const scopedId = consumerScopedEventId(eventId, 'BrandCatalogOnboardingHandler');
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId: scopedId,
        consumerName: 'BrandCatalogOnboardingHandler',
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

  public register(eventBus: EventBus): void {
    eventBus.subscribe('BrandRegistered', async (rawEvent) => {
      const event = rawEvent as DomainEvent<BrandRegisteredCatalogPayload>;
      const p = event.payload;

      let committed = false;
      try {
        committed = await this.uow.transaction(async (tx) => {
          if (!(await this.claimEventOnce(event.eventId, tx))) return false;
          await this.catalogRepo.initializeBrandCatalogInTx(tx, {
            ...p,
            actorId: event.metadata.actorId,
          });
          return true;
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Catalog onboarding failed';
        await this.eventBus.publish([
          {
            eventId: crypto.randomUUID(),
            aggregateId: p.brandId,
            aggregateType: 'CatalogOnboarding',
            eventType: 'BrandOnboardingStepFailed',
            version: 1,
            occurredAt: new Date(),
            payload: {
              brandId: p.brandId,
              branchId: p.branchId,
              ownerStaffId: p.ownerStaffId,
              failedStep: 'CATALOG_INITIALIZATION',
              reason,
            },
            metadata: event.metadata,
          },
        ]);
        return;
      }

      if (!committed) return;

      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'CatalogOnboarding',
          eventType: 'BrandCatalogInitialized',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            branchId: p.branchId,
          },
          metadata: event.metadata,
        },
      ]);
      this.log.info`Initialized PricingPolicy, Main Menu Category & Snapshot for ${p.brandId}`;
    });

    eventBus.subscribe('BrandOnboardingCompensationRequested', async (rawEvent) => {
      const event = rawEvent as DomainEvent<CompensationCatalogPayload>;
      await this.uow.transaction((tx) =>
        this.catalogRepo.purgeBrandCatalogInTx(tx, event.payload.brandId, event.payload.branchId),
      );
      this.log.info`Purged uncommitted Catalog records for failed brand ${event.payload.brandId}`;
    });
  }
}
