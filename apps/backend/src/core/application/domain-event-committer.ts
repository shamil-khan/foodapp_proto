import type { AggregateRoot } from '@/core/domain/aggregate-root';

// Single-signature persistence contract committing raised domain events and periodic Mementos
export interface DomainEventCommitter {
  commit<TState>(aggregate: AggregateRoot<TState>): Promise<void>;
}
