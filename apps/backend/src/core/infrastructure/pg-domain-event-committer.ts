import type { UnitOfWork } from '@foodapp/db';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { EventBus } from '@/core/application/event-bus';
import type { AggregateRoot } from '@/core/domain/aggregate-root';
import type { PgEventStore } from '@/core/infrastructure/pg-event-store';

// Appends raised events + periodic Memento in a short transaction, then publishes post-commit to EventBus
export class PgDomainEventCommitter implements DomainEventCommitter {
  private readonly uow: UnitOfWork;
  private readonly eventStore: PgEventStore;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventStore: PgEventStore, eventBus: EventBus) {
    this.uow = uow;
    this.eventStore = eventStore;
    this.eventBus = eventBus;
  }

  async commit<TState>(aggregate: AggregateRoot<TState>): Promise<void> {
    const events = aggregate.pullDomainEvents();
    if (events.length === 0) return;

    const memento = aggregate.shouldTakeMemento() ? aggregate.createMemento() : undefined;

    // 1. Short atomic transaction persisting raised events & periodic Memento
    await this.uow.transaction(async (tx) => {
      await this.eventStore.appendEvents(events, memento, tx);
    });

    // 2. Post-commit EventBus dispatch to Sagas & stateless *EventHandlers
    await this.eventBus.publish(events);
  }
}
