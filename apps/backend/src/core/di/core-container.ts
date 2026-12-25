import { dbReader, redisClient, unitOfWork } from '@foodapp/db';
import { Container } from '@inferdi/inferdi';
import { withContext } from '@logtape/logtape';
import { env } from '@/config/env';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import { AuthorizationPolicy, type RequestContext } from '@/core/application/authorization';
import { type EventBus, InMemoryEventBus } from '@/core/application/event-bus';
import {
  CORE_TOKENS,
  type CoreDeps,
  CoreSystemClock,
  type DisposableScope,
  getActiveChildScopeFactory,
} from '@/core/di/core-tokens';
import { PgDomainEventCommitter } from '@/core/infrastructure/pg-domain-event-committer';
import { PgEventStore } from '@/core/infrastructure/pg-event-store';
import { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { ReadRepository } from '@/core/infrastructure/read-repository';
import { RedisIdempotencyStore } from '@/core/services/idempotency-middleware';
import type { AppLogger } from '@/logger';

export * from '@/core/di/bounded-context';

export * from '@/core/di/core-tokens';

export const sharedEventBus = new InMemoryEventBus();

export const sharedIdempotencyStore = new RedisIdempotencyStore(redisClient);

// Wraps background child scopes in LogTape AsyncLocalStorage so async logs retain [RequestID: ...]
const lazyChildScopeFactory = (inputs: {
  readonly request: RequestContext;
  readonly log: AppLogger;
}): DisposableScope => {
  const scope = getActiveChildScopeFactory()(inputs);
  return {
    get: <T = unknown>(key: string): T =>
      withContext(
        {
          requestId: inputs.request.requestId,
        },
        () => scope.get<T>(key),
      ),
    dispose: () => scope.dispose(),
  };
};

// Shared singleton and request-scoped infrastructure DI container
export const coreContainer: Container<CoreDeps> = new Container()
  .declareScopeInputs<{
    request: RequestContext;
    log: AppLogger;
  }>()
  .registerValue(CORE_TOKENS.ENV, env)
  .registerValue(CORE_TOKENS.READ_DB, dbReader)
  .registerValue(CORE_TOKENS.UOW, unitOfWork)
  .registerClass(
    CORE_TOKENS.READ_REPO,
    ReadRepository,
    [
      CORE_TOKENS.READ_DB,
    ],
    'singleton',
  )
  .registerValue(CORE_TOKENS.REDIS, redisClient)
  .registerValue<typeof CORE_TOKENS.EVENT_BUS, EventBus>(CORE_TOKENS.EVENT_BUS, sharedEventBus)
  .registerValue(CORE_TOKENS.IDEMPOTENCY_STORE, sharedIdempotencyStore)
  .registerValue(CORE_TOKENS.SCOPE_FACTORY, lazyChildScopeFactory)
  .registerClass(CORE_TOKENS.CLOCK, CoreSystemClock, [], 'singleton')
  .registerClass(
    CORE_TOKENS.EVENT_STORE,
    PgEventStore,
    [
      CORE_TOKENS.UOW,
    ],
    'singleton',
  )
  .registerFactory(
    CORE_TOKENS.REHYDRATOR,
    (c): AggregateRehydrator => c.get(CORE_TOKENS.EVENT_STORE),
    [
      CORE_TOKENS.EVENT_STORE,
    ],
    'singleton',
  )
  .registerClass(
    CORE_TOKENS.COMMITTER,
    PgDomainEventCommitter,
    [
      CORE_TOKENS.UOW,
      CORE_TOKENS.EVENT_STORE,
      CORE_TOKENS.EVENT_BUS,
    ],
    'singleton',
  )
  .registerClass(
    CORE_TOKENS.SAGA_REPO,
    PgSagaRepository,
    [
      CORE_TOKENS.UOW,
    ],
    'singleton',
  )
  .registerClass(
    CORE_TOKENS.AUTHZ,
    AuthorizationPolicy,
    [
      CORE_TOKENS.REQUEST,
    ],
    'scoped',
  );
