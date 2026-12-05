import { type DbReader, dbReader, redisClient, type UnitOfWork, unitOfWork } from '@foodapp/db';
import type { OpenAPIHono } from '@hono/zod-openapi';
import {
  Container,
  type Module,
  type ScopeInputMap,
  type Spec,
  type WithRequirements,
} from '@inferdi/inferdi';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '@/container';
import { AuthorizationPolicy, type RequestContext } from '@/core/application/authorization';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { type EventBus, InMemoryEventBus } from '@/core/application/event-bus';
import { PgEventStore } from '@/core/infrastructure/pg-event-store';
import { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { ReadRepository } from '@/core/infrastructure/read-repository';
import {
  type IdempotencyStorePort,
  RedisIdempotencyStore,
} from '@/core/services/idempotency-middleware';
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
  throw new Error('rootContainer not initialized');
};

export function setChildScopeFactory(factory: ChildScopeFactory): void {
  activeChildScopeFactory = factory;
}

/**
 * Shared infrastructure and request-scope DI tokens available to every bounded context.
 */
export const CORE_TOKENS = {
  REQUEST: 'request',
  LOG: 'log',
  READ_DB: 'readDb',
  UOW: 'uow',
  READ_REPO: 'readRepo',
  REDIS: 'redis',
  EVENT_BUS: 'eventBus',
  EVENT_STORE: 'eventStore',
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
  readDb: Spec<DbReader, 'singleton'>;
  uow: Spec<UnitOfWork, 'singleton'>;
  readRepo: Spec<ReadRepository, 'singleton'>;
  redis: Spec<RedisClientType, 'singleton'>;
  eventBus: Spec<EventBus, 'singleton'>;
  eventStore: Spec<PgEventStore, 'singleton'>;
  sagaRepo: Spec<PgSagaRepository, 'singleton'>;
  idempotencyStore: Spec<RedisIdempotencyStore, 'singleton'>;
  clock: Spec<CoreSystemClock, 'singleton'>;
  scopeFactory: Spec<ChildScopeFactory, 'singleton'>;
  authz: WithRequirements<Spec<AuthorizationPolicy, 'scoped'>, 'request'>;
};

/**
 * Core dependency contract extended with request-scoped `commandBus` and `queryBus`.
 * All bounded context modules build against `CoreWithBusDeps` so HTTP controllers can
 * be registered inside their own context module.
 */
export type CoreWithBusDeps = CoreDeps & {
  commandBus: WithRequirements<Spec<CommandBus, 'scoped'>, 'log' | 'request'>;
  queryBus: WithRequirements<Spec<QueryBus, 'scoped'>, 'request'>;
};

export const sharedEventBus = new InMemoryEventBus();

export const sharedIdempotencyStore = new RedisIdempotencyStore(redisClient);

const lazyChildScopeFactory: ChildScopeFactory = (inputs) => activeChildScopeFactory(inputs);

export const coreContainer: Container<CoreDeps> = new Container()
  .declareScopeInputs<{
    request: RequestContext;
    log: AppLogger;
  }>()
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

export interface ContextResolver<TResolved extends ContextServiceMap> {
  get<K extends Extract<keyof TResolved, string>>(key: K): TResolved[K];
}

export interface ContextRouteDeps {
  readonly idempotencyStore: IdempotencyStorePort;
}

export interface ContextRouteMount {
  readonly basePath: string;
  readonly router: OpenAPIHono<AppEnv>;
}

/**
 * Self-contained descriptor for a bounded context vertical slice.
 * Encapsulates DI registrations, CQRS command/query handlers, async domain event
 * subscribers, global `/api/*` middlewares, and OpenAPIHono HTTP route mounts.
 */
export interface BoundedContextBuilder<
  TProvides extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
  TResolved extends ContextServiceMap = ContextServiceMap,
> {
  readonly name: string;
  readonly commandDeps: readonly Extract<keyof TProvides, string>[];
  readonly queryDeps: readonly Extract<keyof TProvides, string>[];
  readonly module: Module<CoreWithBusDeps, TProvides>;
  readonly commands: (c: ContextResolver<TResolved>, commandBus: CommandBus) => void;
  readonly queries: (c: ContextResolver<TResolved>, queryBus: QueryBus) => void;
  readonly subscribers?: (scope: DisposableScope, bus: InMemoryEventBus) => void;
  readonly middlewares?: () => readonly MiddlewareHandler<AppEnv>[];
  readonly routes?: (deps: ContextRouteDeps) => readonly ContextRouteMount[];
}

export function defineBoundedContext<
  TProvides extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
  TResolved extends ContextServiceMap = ContextServiceMap,
>(
  definition: BoundedContextBuilder<TProvides, TResolved>,
): BoundedContextBuilder<TProvides, TResolved> {
  return definition;
}
