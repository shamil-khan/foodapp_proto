import type { AggregateRoot } from '@/core/domain/aggregate-root';

// Read-only aggregate reconstitution contract restoring Memento snapshots and trailing domain events
export interface AggregateRehydrator {
  rehydrate<TState, TAgg extends AggregateRoot<TState>>(
    aggregateId: string,
    factory: (id: string) => TAgg,
    baseline?: TState,
  ): Promise<TAgg | null>;
}
