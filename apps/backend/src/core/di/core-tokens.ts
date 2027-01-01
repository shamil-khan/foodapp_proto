import { AsyncLocalStorage } from 'node:async_hooks';
import type { DbReader, redisClient, UnitOfWork } from '@foodapp/db';
import type { ScopeInputMap, Spec, WithRequirements } from '@inferdi/inferdi';
import type { BackendEnvConfig } from '@/config/env';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { EventBus } from '@/core/application/event-bus';
import { CoreConfigurationError } from '@/core/errors';
import type { PgEventStore } from '@/core/infrastructure/pg-event-store';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { RedisIdempotencyStore } from '@/core/services/idempotency-middleware';
import type { AppLogger } from '@/logger';

export class CoreSystemClock {
  now(): Date {
    return new Date();
  }
}

export type RedisClientType = typeof redisClient;

export type ContextServiceMap = {
  readonly [key: string]: unknown;
};

export interface DisposableScope {
  get<T = unknown>(key: string): T;
  dispose(): Promise<void>;
}

/**
 * Spawns an isolated request-scoped DI container for background domain event
 * consumers without coupling bounded contexts to `src/container.ts`.
 */
export type ChildScopeFactory = (inputs: {
  readonly request: RequestContext;
  readonly log: AppLogger;
}) => DisposableScope;

let activeChildScopeFactory: ChildScopeFactory = () => {
  throw new CoreConfigurationError('CONTAINER_NOT_INITIALIZED', 'rootContainer not initialized');
};

export function setChildScopeFactory(factory: ChildScopeFactory): void {
  activeChildScopeFactory = factory;
}

export function getActiveChildScopeFactory(): ChildScopeFactory {
  return activeChildScopeFactory;
}

let fallbackAmbientScope: DisposableScope | null = null;

export function setFallbackAmbientScope(scope: DisposableScope): void {
  fallbackAmbientScope = scope;
}

const ambientScopeStorage = new AsyncLocalStorage<DisposableScope>();

export function runWithAmbientScope<T>(scope: DisposableScope, fn: () => T): T {
  return ambientScopeStorage.run(scope, fn);
}

export function getAmbientScope(): DisposableScope {
  const scope = ambientScopeStorage.getStore() ?? fallbackAmbientScope;
  if (!scope) {
    throw new CoreConfigurationError(
      'CONTAINER_NOT_INITIALIZED',
      'Ambient DI scope not initialized',
    );
  }
  return scope;
}

export function getAmbientRequest(): RequestContext {
  return getAmbientScope().get<RequestContext>(CORE_TOKENS.REQUEST);
}

/**
 * Shared infrastructure and request-scope DI tokens available to every bounded context.
 */
export const CORE_TOKENS = {
  ENV: 'env',
  REQUEST: 'request',
  LOG: 'log',
  READ_DB: 'readDb',
  UOW: 'uow',
  READ_REPO: 'readRepo',
  REDIS: 'redis',
  EVENT_BUS: 'eventBus',
  EVENT_STORE: 'eventStore',
  REHYDRATOR: 'aggregateRehydrator',
  COMMITTER: 'domainEventCommitter',
  SAGA_REPO: 'sagaRepo',
  IDEMPOTENCY_STORE: 'idempotencyStore',
  CLOCK: 'clock',
  AUTHZ: 'authz',
  SCOPE_FACTORY: 'scopeFactory',
  COMMAND_BUS: 'commandBus',
  QUERY_BUS: 'queryBus',
} as const;

export type CoreDeps = ScopeInputMap<{
  request: RequestContext;
  log: AppLogger;
}> & {
  env: Spec<BackendEnvConfig, 'singleton'>;
  readDb: Spec<DbReader, 'singleton'>;
  uow: Spec<UnitOfWork, 'singleton'>;
  readRepo: Spec<ReadRepository, 'singleton'>;
  redis: Spec<RedisClientType, 'singleton'>;
  eventBus: Spec<EventBus, 'singleton'>;
  eventStore: Spec<PgEventStore, 'singleton'>;
  aggregateRehydrator: Spec<AggregateRehydrator, 'singleton'>;
  domainEventCommitter: Spec<DomainEventCommitter, 'singleton'>;
  sagaRepo: Spec<PgSagaRepository, 'singleton'>;
  idempotencyStore: Spec<RedisIdempotencyStore, 'singleton'>;
  clock: Spec<CoreSystemClock, 'singleton'>;
  scopeFactory: Spec<ChildScopeFactory, 'singleton'>;
  authz: WithRequirements<Spec<AuthorizationPolicy, 'scoped'>, 'request'>;
};

/**
 * Core dependency contract extended with singleton `commandBus` and `queryBus`.
 * All bounded context modules build against `CoreWithBusDeps` so HTTP controllers can
 * be registered inside their own context module as singletons.
 */
export type CoreWithBusDeps = CoreDeps & {
  commandBus: Spec<CommandBus, 'singleton'>;
  queryBus: Spec<QueryBus, 'singleton'>;
};
