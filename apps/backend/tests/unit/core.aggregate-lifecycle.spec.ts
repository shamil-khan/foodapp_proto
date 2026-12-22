import { describe, expect, it } from 'vitest';
import { InMemoryEventBus } from '@/core/application/event-bus';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import type { DomainError } from '@/core/domain/result';
import { PgDomainEventCommitter } from '@/core/infrastructure/pg-domain-event-committer';
import { PgEventStore } from '@/core/infrastructure/pg-event-store';
import { createFakeUnitOfWork } from '../helpers/fake-uow';

interface CounterState {
  count: number;
}

class CounterAggregate extends AggregateRoot<CounterState> {
  private constructor(
    id: string,
    state: CounterState = {
      count: 0,
    },
  ) {
    super(id, 'CounterAggregate', state);
  }

  public static empty(id: string): CounterAggregate {
    return new CounterAggregate(id);
  }

  public increment(step: number, metadata: EventMetadata): void {
    this.raiseEvent<{
      readonly step: number;
    }>(
      'CounterIncremented',
      {
        step,
      },
      metadata,
    );
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 2 === 0;
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'CounterIncremented') {
      const payload = event.payload as {
        readonly step: number;
      };
      this.state.count += payload.step;
    }
  }

  public get count(): number {
    return this.state.count;
  }
}

describe('core.aggregate-lifecycle — PgEventStore.rehydrate, Optimistic Concurrency & PgDomainEventCommitter', () => {
  it('rehydrates aggregate from v0 baseline when no prior events exist in PgEventStore', async () => {
    const uow = createFakeUnitOfWork({
      queryOne: async () => null,
      queryMany: async () => [],
    });
    const store = new PgEventStore(uow);

    const missing = await store.rehydrate('counter-missing', CounterAggregate.empty);
    expect(missing).toBeNull();

    const restored = await store.rehydrate('counter-seeded', CounterAggregate.empty, {
      count: 10,
    });
    expect(restored).not.toBeNull();
    expect(restored?.version).toBe(0);
    expect(restored?.count).toBe(10);
  });

  it('rehydrates aggregate from Memento checkpoint plus trailing events', async () => {
    const uow = createFakeUnitOfWork({
      queryOne: async () => ({
        aggregateId: 'counter-1',
        aggregateType: 'CounterAggregate',
        version: 2,
        snapshot: {
          count: 5,
        },
        createdAt: new Date(),
      }),
      queryMany: async () => [
        {
          id: 'evt-3',
          aggregateId: 'counter-1',
          aggregateType: 'CounterAggregate',
          version: 3,
          eventType: 'CounterIncremented',
          payload: {
            step: 4,
          },
          metadata: {
            actorId: 'actor-1',
          },
          occurredAt: new Date(),
        },
      ],
    });

    const store = new PgEventStore(uow);
    const agg = await store.rehydrate('counter-1', CounterAggregate.empty);

    expect(agg?.version).toBe(3);
    expect(agg?.count).toBe(9);
  });

  it('maps PostgreSQL unique_violation (23505) to DomainError 409 CONCURRENCY_CONFLICT', async () => {
    const uow = createFakeUnitOfWork({
      execute: async () => {
        const pgErr = Object.assign(new Error('duplicate key value violates unique constraint'), {
          code: '23505',
        });
        throw pgErr;
      },
    });
    const store = new PgEventStore(uow);

    const agg = CounterAggregate.empty('counter-conflict');
    agg.increment(1, {
      actorId: 'actor-1',
    });

    await expect(store.appendEvents(agg.pullDomainEvents())).rejects.toMatchObject({
      code: 'CONCURRENCY_CONFLICT',
      statusCode: 409,
    } satisfies Partial<DomainError>);
  });

  it('commits events + periodic Memento inside transaction and publishes post-commit to EventBus', async () => {
    const timeline: string[] = [];
    const baseUow = createFakeUnitOfWork({
      execute: async () => {
        timeline.push('DB_WRITE');
        return 1;
      },
    });
    const uow = Object.assign({}, baseUow, {
      transaction: async <T>(work: Parameters<typeof baseUow.transaction<T>>[0]): Promise<T> => {
        timeline.push('TX_BEGIN');
        const out = await baseUow.transaction(work);
        timeline.push('TX_COMMIT');
        return out;
      },
    });

    const bus = new InMemoryEventBus();
    bus.subscribe('CounterIncremented', async () => {
      timeline.push('BUS_PUBLISHED');
    });

    const store = new PgEventStore(uow);
    const committer = new PgDomainEventCommitter(uow, store, bus);

    const agg = CounterAggregate.empty('counter-commit');
    agg.increment(2, {
      actorId: 'actor-1',
    });
    agg.increment(3, {
      actorId: 'actor-1',
    });

    await committer.commit(agg);

    const commitIdx = timeline.indexOf('TX_COMMIT');
    const publishIdx = timeline.indexOf('BUS_PUBLISHED');
    expect(commitIdx).toBeGreaterThan(0);
    expect(publishIdx).toBeGreaterThan(commitIdx);
  });
});
