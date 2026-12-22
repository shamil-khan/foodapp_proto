# Event-Sourced DDD & CQRS Architecture Guide

## 1. Core Architectural Principles

1. **Command / Query Segregation (CQRS):**
   - **Write Side (`*CommandHandler`):** Rehydrates an `AggregateRoot` via `AggregateRehydrator`, executes domain behavior that raises granular `DomainEvent`s, and persists via `DomainEventCommitter.commit(aggregate)`.
   - **Read Side (`*QueryHandler`):** Queries flat read-model projections directly via `ReadRepository` into plain DTOs—never hydrates aggregates for reads.
2. **Zero God-Mode Repositories:**
   - Custom `Pg*Repository` classes are eliminated for event-sourced aggregates.
   - All bounded contexts share two core lifecycle contracts: `AggregateRehydrator` (`rehydrate`) and `DomainEventCommitter` (`commit`).
3. **Granular Delta Events:**
   - Every domain mutation raises a targeted event carrying only the changed fields (`NoteContentUpdated`), never a full-row dump.
4. **Memento Snapshots:**
   - Aggregates capture periodic state snapshots (`shouldTakeMemento()`). `rehydrate()` loads the latest Memento + only events newer than that Memento's version.
5. **Post-Commit `EventBus` & Stateful `Saga`s:**
   - `DomainEventCommitter.commit(aggregate)` appends events + Memento inside a short `UnitOfWork` transaction, then publishes to `EventBus` post-commit.
   - **Stateless `*EventHandler`s** (`execute(event)`) handle single-step side effects (e.g., cache invalidation) and are subscribed via DI in `<ctx>-module.ts`.
   - **Cross-context multi-step workflows & compensations** are orchestrated exclusively by stateful **`Saga`s** dispatching commands via `CommandBus` (never `EventHandler -> Command` chains).
6. **Strict Naming Conventions:**
   - `*CommandHandler` — Command use-case orchestrator
   - `*QueryHandler` — Read-side query projector
   - `*EventHandler` — Stateless post-commit event listener (`execute(event)` only)
   - `*Saga` — Stateful cross-context process manager

---

## 2. Core Contracts (`core/application/`)

```typescript
// core/application/aggregate-lifecycle.ts
import type { AggregateRoot } from '@/core/domain/aggregate-root';

// Restores aggregate state from Memento snapshots and historical domain events
export interface AggregateRehydrator {
  rehydrate<TState, TAgg extends AggregateRoot<TState>>(
    aggregateId: string,
    factory: (id: string) => TAgg,
    baseline?: TState,
  ): Promise<TAgg | null>;
}

// Atomically commits raised events + periodic Memento and dispatches post-commit
export interface DomainEventCommitter {
  commit<TState>(aggregate: AggregateRoot<TState>): Promise<void>;
}
```

```typescript
// core/application/event-bus.ts
import type { DomainEvent } from '@/core/domain/domain-event';

// Pure single-method EventHandler contract (subscribed via DI in <ctx>-module.ts)
export interface EventHandler<TPayload = unknown> {
  execute(event: DomainEvent<TPayload>): Promise<void>;
}
```

---

## 3. Core Infrastructure (`core/infrastructure/`)

```typescript
// core/infrastructure/pg-event-store.ts
export class PgEventStore implements AggregateRehydrator {
  // ... loadStream & appendEvents ...

  async rehydrate<TState, TAgg extends AggregateRoot<TState>>(
    aggregateId: string,
    factory: (id: string) => TAgg,
    baseline?: TState,
  ): Promise<TAgg | null> {
    const { events, memento } = await this.loadStream<TState>(aggregateId);
    if (!baseline && !memento && events.length === 0) return null;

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
```
```typescript
// core/infrastructure/pg-domain-event-committer.ts
import type { UnitOfWork } from '@foodapp/db';
import type { DomainEventCommitter } from '@/core/application/aggregate-lifecycle';
import type { EventBus } from '@/core/application/event-bus';
import type { AggregateRoot } from '@/core/domain/aggregate-root';
import type { PgEventStore } from '@/core/infrastructure/pg-event-store';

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
```

---

## 4. Domain Layer: `NoteAggregate` (`notes/domain/`)

```typescript
// notes/domain/note-events.ts
export interface NoteCreatedPayload {
  readonly noteId: string;
  readonly authorId: string;
  readonly title: string;
  readonly content: string;
}

export interface NoteContentUpdatedPayload {
  readonly noteId: string;
  readonly content: string;
}

export interface NoteArchivedPayload {
  readonly noteId: string;
  readonly archivedBy: string;
}
```

```typescript
// notes/domain/note-aggregate.ts
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  NoteArchivedPayload,
  NoteContentUpdatedPayload,
  NoteCreatedPayload,
} from '@/notes/domain/note-events';

export interface NoteState {
  id: string;
  authorId: string;
  title: string;
  content: string;
  isArchived: boolean;
}

export class NoteAggregate extends AggregateRoot<NoteState> {
  private constructor(id: string, state: NoteState) {
    super(id, 'NoteAggregate', state);
  }

  public static empty(id: string): NoteAggregate {
    return new NoteAggregate(id, {
      id,
      authorId: '',
      title: '',
      content: '',
      isArchived: false,
    });
  }

  public static create(
    noteId: string,
    params: { readonly authorId: string; readonly title: string; readonly content: string },
    metadata: EventMetadata,
  ): Result<NoteAggregate> {
    const cleanTitle = params.title.trim();
    if (cleanTitle.length < 2) {
      return err(new DomainError('INVALID_TITLE', 'Note title must be at least 2 chars.', 400));
    }

    const agg = NoteAggregate.empty(noteId);
    agg.raiseEvent<NoteCreatedPayload>(
      'NoteCreated',
      {
        noteId,
        authorId: params.authorId,
        title: cleanTitle,
        content: params.content.trim(),
      },
      metadata,
    );
    return ok(agg);
  }
```

```typescript
  // Raises a 1-field delta event when content changes
  public updateContent(rawContent: string, metadata: EventMetadata): Result<void> {
    if (this.state.isArchived) {
      return err(new DomainError('NOTE_ARCHIVED', 'Cannot edit an archived note.', 409));
    }

    const cleanContent = rawContent.trim();
    if (cleanContent === this.state.content) {
      return ok(undefined);
    }

    this.raiseEvent<NoteContentUpdatedPayload>(
      'NoteContentUpdated',
      {
        noteId: this.id,
        content: cleanContent,
      },
      metadata,
    );
    return ok(undefined);
  }

  public archive(actorId: string, metadata: EventMetadata): Result<void> {
    if (this.state.isArchived) {
      return ok(undefined);
    }

    this.raiseEvent<NoteArchivedPayload>(
      'NoteArchived',
      {
        noteId: this.id,
        archivedBy: actorId,
      },
      metadata,
    );
    return ok(undefined);
  }

  // Captures Memento snapshot every 10 versions
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 10 === 0;
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'NoteCreated') {
      const p = event.payload as NoteCreatedPayload;
      this.state.id = p.noteId;
      this.state.authorId = p.authorId;
      this.state.title = p.title;
      this.state.content = p.content;
      this.state.isArchived = false;
    } else if (event.eventType === 'NoteContentUpdated') {
      const p = event.payload as NoteContentUpdatedPayload;
      this.state.content = p.content;
    } else if (event.eventType === 'NoteArchived') {
      this.state.isArchived = true;
    }
  }

  public get snapshot(): Readonly<NoteState> {
    return this.state;
  }
}
```

## 5. Application Layer: `*CommandHandler`, `*EventHandler` & `*Saga` (`notes/application/`)

```typescript
// notes/application/update-note-content-command.ts
import type { RequestContext } from '@/container';
import type {
  AggregateRehydrator,
  DomainEventCommitter,
} from '@/core/application/aggregate-lifecycle';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { NoteAggregate } from '@/notes/domain/note-aggregate';

export interface UpdateNoteContentCommand extends Command<Result<void>> {
  readonly noteId: string;
  readonly content: string;
}

// Rehydrate -> Raise -> Commit (zero UnitOfWork or SQL in CommandHandler)
export class UpdateNoteContentCommandHandler
  implements CommandHandler<UpdateNoteContentCommand, Result<void>>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.request = request;
  }

  async execute(cmd: UpdateNoteContentCommand): Promise<Result<void>> {
    const note = await this.rehydrator.rehydrate(cmd.noteId, NoteAggregate.empty);
    if (!note) {
      return err(new DomainError('NOTE_NOT_FOUND', 'Note not found.', 404));
    }

    const res = note.updateContent(cmd.content, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
    });
    if (!res.ok) return res;

    await this.committer.commit(note);
    return ok(undefined);
  }
}
```

---

```typescript
// notes/application/events/note-archived-cache-event-handler.ts
import type { EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { NoteArchivedPayload } from '@/notes/domain/note-events';

// Stateless *EventHandler: only execute(event), subscribed via DI in notes-module.ts
export class NoteArchivedCacheEventHandler implements EventHandler<NoteArchivedPayload> {
  private readonly cache: NoteCachePort;

  constructor(cache: NoteCachePort) {
    this.cache = cache;
  }

  async execute(event: DomainEvent<NoteArchivedPayload>): Promise<void> {
    await this.cache.evictNote(event.payload.noteId);
  }
}
```

```typescript
// notes/application/sagas/note-publish-saga.ts
import type { CommandBus } from '@/core/application/cqrs';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import type { NoteCreatedPayload } from '@/notes/domain/note-events';

// Stateful Saga orchestrating cross-context workflows & compensation via CommandBus
export class NotePublishSaga {
  private readonly sagaRepo: PgSagaRepository;
  private readonly commandBus: CommandBus;

  constructor(sagaRepo: PgSagaRepository, commandBus: CommandBus) {
    this.sagaRepo = sagaRepo;
    this.commandBus = commandBus;
  }

  async onNoteCreated(event: DomainEvent<NoteCreatedPayload>): Promise<void> {
    const p = event.payload;
    await this.sagaRepo.saveState({
      sagaId: p.noteId,
      sagaType: 'NotePublishSaga',
      step: 'INDEXING_SEARCH',
      payload: {
        noteId: p.noteId,
        authorId: p.authorId,
      },
    });

    const indexRes = await this.commandBus.dispatch('IndexNoteInSearch', {
      noteId: p.noteId,
      title: p.title,
    });

    if (!indexRes.ok) {
      await this.commandBus.dispatch('ArchiveNote', {
        noteId: p.noteId,
      });
      await this.sagaRepo.saveState({
        sagaId: p.noteId,
        sagaType: 'NotePublishSaga',
        step: 'COMPENSATED',
        payload: {
          noteId: p.noteId,
        },
      });
      return;
    }

    await this.sagaRepo.saveState({
      sagaId: p.noteId,
      sagaType: 'NotePublishSaga',
      step: 'COMPLETED',
      payload: {
        noteId: p.noteId,
      },
    });
  }
}
```

## 6. DI Subscription Wiring (`notes/di/notes-module.ts`)

```typescript
subscribers: (scope, bus) => {
  bus.subscribe('NoteArchived', (event) =>
    scope
      .get<NoteArchivedCacheEventHandler>(NOTES_TOKENS.NOTE_ARCHIVED_CACHE_EVENT_HANDLER)
      .execute(event as DomainEvent<NoteArchivedPayload>),
  );

  bus.subscribe('NoteCreated', (event) =>
    scope
      .get<NotePublishSaga>(NOTES_TOKENS.NOTE_PUBLISH_SAGA)
      .onNoteCreated(event as DomainEvent<NoteCreatedPayload>),
  );
},
```

---

## 7. Architectural Audit Reference & Known Cons

Use this reference to verify `core` and every bounded context (`support`, `orders`, `billing`, `loyalty`, `brand`, `catalog`, `iam`) during code review and refactoring.

### A. Core Infrastructure Standards (`core/`)

- **1. Isolated Post-Commit `EventBus` (`core/application/event-bus.ts`):** `InMemoryEventBus.publish()` uses `Promise.allSettled(...)` and logs rejected subscriber promises so one failing listener never starves sibling subscribers.
- **2. `EventHandler<TPayload>` Contract (`core/application/event-bus.ts`):** Defines `EventHandler<TPayload>` with a single `execute(event: DomainEvent<TPayload>): Promise<void>` method; `bus.subscribe(...)` is wired exclusively in `<ctx>-module.ts`.
- **3. Lifecycle Abstractions (`core/application/aggregate-lifecycle.ts`):** Defines `AggregateRehydrator` (`rehydrate`) and `DomainEventCommitter` (`commit`) so `*CommandHandler`s never import `PgEventStore` or `UnitOfWork`.
- **4. `PgEventStore.rehydrate` & Concurrency Mapping (`core/infrastructure/pg-event-store.ts`):** Implements `rehydrate(id, factory, baseline?)` (supporting Mementos, trailing events, and `v0` baseline rows) and maps PostgreSQL SQLSTATE `23505` (`unique_violation`) to `DomainError('CONCURRENCY_CONFLICT', ..., 409)`.
- **5. `PgDomainEventCommitter` & DI Tokens (`core/infrastructure/pg-domain-event-committer.ts`, `core/di/core-container.ts`):** Commits events + Memento in a short `uow.transaction` and dispatches `eventBus.publish(events)` post-commit; exposes `CORE_TOKENS.REHYDRATOR` and `CORE_TOKENS.COMMITTER`.
- **6. Shared Idempotency Key Helper (`core/domain/domain-event.ts`):** Exports `consumerScopedEventId(eventId, consumerName)` from `core` without duplicate copies in bounded contexts.
- **7. Trace Context Propagation (`core/di/core-container.ts`):** Wraps background `SCOPE_FACTORY` execution in LogTape `withContext({ requestId })` so post-commit Saga/EventHandler logs preserve `[RequestID: ...]`.

### B. Per-Module DDD, CQRS & Type-Safety Standards

- **8. Strict Naming Conventions:** All classes follow `*CommandHandler`, `*QueryHandler`, `*EventHandler`, and `*Saga`.
- **9. Zero `UnitOfWork` / SQL Builders in `*CommandHandler`s:** Command handlers inject only `AggregateRehydrator`, `DomainEventCommitter`, `ReadRepository` (own-context tables only), `AuthorizationPolicy`, `RequestContext`, and narrow domain ports—never `UnitOfWork` or `sqlInsert`/`sqlUpdate`/`sqlDelete`.
- **10. No God-Mode Repositories:** Event-sourced aggregates use `AggregateRehydrator` + `DomainEventCommitter` rather than monolithic `Pg*Repository` classes with giant `if/switch` projection blocks.
- **11. Read-Model SQL Synchronization:** For relational tables queried by `*QueryHandler`s, minimal, idempotent `*EventHandler` updates (claiming `consumerScopedEventId` in `ProcessedEventTable`) keep read tables in sync with `DomainEventStoreTable`.
- **12. Baseline Rehydration for Seeded Rows:** Any aggregate that may be pre-populated by SQL seed scripts passes a `v0` `baseline` snapshot into `rehydrator.rehydrate(id, factory, baseline)` when no prior events exist.
- **13. Sagas Orchestrate via `CommandBus`:** Stateful `*Saga` classes persist state in `PgSagaRepository` and dispatch forward/compensating commands via `CommandBus` (never mutating aggregates directly or chaining `EventHandler -> Command`).
- **14. Propagate `event.metadata` in Async Consumers:** Post-commit `*Saga` and `*EventHandler` instances construct child `RequestContext` and command metadata from `event.metadata` (`actorId`, `brandId`, `requestId`), never ambient HTTP request state.
- **15. Zero Cross-Context Drizzle Table Imports:** A bounded context never imports `*Table` definitions belonging to another bounded context; cross-context reads use narrow application `Port` interfaces.
- **16. Type-Safe `sqlDelete` in Compensations:** Raw `tx.executeRaw('DELETE FROM ...')` statements are replaced with type-safe `sqlDelete(...)`.
- **17. Strong OpenAPI & Controller DTOs:** Zero `z.record(z.string(), z.unknown())` response schemas and zero `as unknown as Record<string, unknown>` casts in controllers.
- **18. Zero Spread Operators (`...`):** Object and array spread operators (`...`) are replaced with explicit property mapping, `Object.assign(...)`, and `Array.from(...)`.
- **19. No Duplicate Route Guards in Controllers:** Route-level `guard(...)` policies and handler-level `AuthorizationPolicy` assertions handle authorization without repeating 401/403 actor checks inside controller methods.
- **20. Additive-Only Event Schemas:** Event payloads only add optional fields with defaults in `aggregate.apply()`—never rename or delete existing payload keys.

### C. Production Scale Considerations

- **21. Transactional Outbox & Dead-Letter Replay:** Add a background outbox poller over `DomainEventStoreTable` + failed subscriber retry table before multi-instance production deployment.
- **22. Stuck Saga Sweeper & `ProcessedEvent` Retention:** Add periodic cleanup for `ProcessedEvent` rows older than 30 days and timeout recovery for `SagaState` rows stuck in `RUNNING`.
