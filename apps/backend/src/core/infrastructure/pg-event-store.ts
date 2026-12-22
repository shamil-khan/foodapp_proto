import {
  AggregateMementoTable,
  type DbExecutor,
  DomainEventStoreTable,
  sqlInsert,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import type { Memento } from '@/core/domain/memento';
import { DomainError } from '@/core/domain/result';

// Checks whether a thrown error represents a PostgreSQL unique_violation (SQLSTATE 23505)
function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (
      error as {
        readonly code?: string;
      }
    ).code === '23505'
  );
}

// PostgreSQL event store & Memento snapshot adapter implementing AggregateRehydrator
export class PgEventStore implements AggregateRehydrator {
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  // Appends domain events and optional Memento snapshot, mapping version collisions to 409 CONCURRENCY_CONFLICT
  async appendEvents(
    events: readonly DomainEvent<unknown>[],
    memento?: Memento<unknown>,
    externalTx?: DbExecutor,
  ): Promise<void> {
    if (events.length === 0) return;

    const writeWith = async (tx: DbExecutor): Promise<void> => {
      try {
        for (const event of events) {
          const insertEvent = sqlInsert(DomainEventStoreTable)
            .values({
              id: event.eventId,
              aggregateId: event.aggregateId,
              aggregateType: event.aggregateType,
              version: event.version,
              eventType: event.eventType,
              payload: event.payload as Record<string, unknown>,
              metadata: event.metadata as unknown as Record<string, unknown>,
              occurredAt: event.occurredAt,
              createdBy: event.metadata.actorId,
            })
            .compile();

          await tx.execute(insertEvent);
        }

        if (memento) {
          const actorId = events[0].metadata.actorId;
          const mCols = AggregateMementoTable.cols;

          const insertMemento = sqlInsert(AggregateMementoTable)
            .values({
              aggregateId: memento.aggregateId,
              aggregateType: memento.aggregateType,
              version: memento.version,
              snapshot: memento.state as Record<string, unknown>,
              createdBy: actorId,
            })
            .onConflictDoNothing([
              mCols.aggregateId,
              mCols.version,
            ])
            .compile();

          await tx.execute(insertMemento);
        }
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new DomainError(
            'CONCURRENCY_CONFLICT',
            'Aggregate stream was modified concurrently. Please retry.',
            409,
          );
        }
        throw error;
      }
    };

    if (externalTx) {
      await writeWith(externalTx);
      return;
    }

    await this.uow.transaction(writeWith);
  }

  // Loads latest Memento checkpoint and trailing domain events for an aggregate stream
  async loadStream<TState>(aggregateId: string): Promise<{
    events: DomainEvent<unknown>[];
    memento?: Memento<TState>;
  }> {
    const mCols = AggregateMementoTable.cols;
    const mementoQuery = sqlSelect(AggregateMementoTable)
      .select([
        mCols.aggregateId,
        mCols.aggregateType,
        mCols.version,
        mCols.snapshot,
        mCols.createdAt,
      ])
      .whereEq(mCols.aggregateId, aggregateId)
      .orderBy(mCols.version, 'DESC')
      .take(1)
      .compile();

    const latestMemento = await this.uow.queryOne(mementoQuery);
    const fromVersion = latestMemento ? latestMemento.version : 0;

    const eCols = DomainEventStoreTable.cols;
    const eventsQuery = sqlSelect(DomainEventStoreTable)
      .select([
        eCols.id,
        eCols.aggregateId,
        eCols.aggregateType,
        eCols.version,
        eCols.eventType,
        eCols.payload,
        eCols.metadata,
        eCols.occurredAt,
      ])
      .whereEq(eCols.aggregateId, aggregateId)
      .whereGt(eCols.version, fromVersion)
      .orderBy(eCols.version, 'ASC')
      .compile();

    const eventRows = await this.uow.queryMany(eventsQuery);

    return {
      memento: latestMemento
        ? {
            aggregateId: latestMemento.aggregateId,
            aggregateType: latestMemento.aggregateType,
            version: latestMemento.version,
            state: latestMemento.snapshot as TState,
            createdAt: latestMemento.createdAt,
          }
        : undefined,
      events: eventRows.map((row) => ({
        eventId: row.id,
        aggregateId: row.aggregateId,
        aggregateType: row.aggregateType,
        version: row.version,
        eventType: row.eventType,
        payload: row.payload,
        metadata: row.metadata as unknown as EventMetadata,
        occurredAt: row.occurredAt,
      })),
    };
  }

  // Rehydrates any AggregateRoot from PgEventStore Memento + event stream (with optional v0 baseline)
  async rehydrate<TState, TAgg extends AggregateRoot<TState>>(
    aggregateId: string,
    factory: (id: string) => TAgg,
    baseline?: TState,
  ): Promise<TAgg | null> {
    const { events, memento } = await this.loadStream<TState>(aggregateId);
    if (!baseline && !memento && events.length === 0) {
      return null;
    }

    const aggregate = factory(aggregateId);
    if (baseline && !memento) {
      aggregate.restoreFromMemento({
        aggregateId,
        aggregateType: aggregate.aggregateType,
        version: 0,
        createdAt: new Date(),
        state: baseline,
      });
    }
    if (memento || events.length > 0) {
      aggregate.loadFromHistory(events, memento);
    }
    return aggregate;
  }
}
