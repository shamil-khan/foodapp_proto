import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Container, Module, Spec } from '@inferdi/inferdi';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextServiceMap, CoreWithBusDeps } from '@/core/di/core-tokens';
import { CoreConfigurationError } from '@/core/errors';
import type { IdempotencyStorePort } from '@/core/services/idempotency-middleware';

// Symbol used to unwrap the underlying raw Inferdi Container from a token-tracking Proxy
const RAW_CONTAINER = Symbol('rawContainer');

// Supports strictly inferred token resolution (`get(TOKEN)`)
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

// Automatically infers all resolved singleton and scoped service types for a bounded context module
export type InferContextResolved<
  TProvides extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
> = Container.Resolve<Container<CoreWithBusDeps & TProvides>>;

/**
 * Self-contained descriptor for a bounded context vertical slice.
 * Encapsulates DI registrations, CQRS command/query handlers, async domain event
 * subscribers, global `/api/*` middlewares, and OpenAPIHono HTTP route mounts.
 */
export interface BoundedContextBuilder<
  TProvides extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
> {
  readonly name: string;
  readonly module: Module<CoreWithBusDeps, TProvides>;
  readonly commands: (
    c: ContextResolver<InferContextResolved<TProvides>>,
    commandBus: CommandBus,
  ) => void;
  readonly queries: (
    c: ContextResolver<InferContextResolved<TProvides>>,
    queryBus: QueryBus,
  ) => void;
  readonly subscribers?: (
    scope: ContextResolver<InferContextResolved<TProvides>>,
    bus: InMemoryEventBus,
  ) => void;
  readonly middlewares?: () => readonly MiddlewareHandler<AppEnv>[];
  readonly routes?: (deps: ContextRouteDeps) => readonly ContextRouteMount[];
}

// Tracks claimed DI tokens per root container instance so duplicate registrations across modules fail fast
const claimedTokensByContainer = new WeakMap<object, Map<string, string>>();

// Records a claimed token on the active container and throws on cross-module collision
function claimDiToken(claimed: Map<string, string>, token: string, moduleName: string): void {
  const existingOwner = claimed.get(token);
  if (existingOwner && existingOwner !== moduleName) {
    throw new CoreConfigurationError(
      'DUPLICATE_DI_TOKEN',
      `Duplicate DI token "${token}" registered by module "${moduleName}" (already registered by "${existingOwner}").`,
    );
  }
  claimed.set(token, moduleName);
}

// Unwraps the raw Inferdi Container if `candidate` is wrapped in a token-tracking Proxy
function unwrapRawContainer<TDeps extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>>(
  candidate: Container<TDeps>,
): Container<TDeps> {
  const raw = (
    candidate as unknown as {
      readonly [RAW_CONTAINER]?: Container<TDeps>;
    }
  )[RAW_CONTAINER];
  return raw ?? candidate;
}

// Wraps a raw Inferdi Container in a Proxy to record every registered token under `moduleName` without nesting proxies
function wrapContainerForModule<
  TDeps extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
>(
  rawContainer: Container<TDeps>,
  claimed: Map<string, string>,
  moduleName: string,
): Container<TDeps> {
  return new Proxy(rawContainer, {
    get(target, prop) {
      if (prop === RAW_CONTAINER) {
        return target;
      }
      if (prop === 'registerClass' || prop === 'registerFactory' || prop === 'registerValue') {
        return (...args: unknown[]) => {
          const token = args[0];
          if (typeof token === 'string') {
            claimDiToken(claimed, token, moduleName);
          }
          const fn = Reflect.get(target, prop, target) as (
            ...fnArgs: unknown[]
          ) => Container<TDeps>;
          const nextRaw = fn.apply(target, args);
          return wrapContainerForModule(nextRaw, claimed, moduleName);
        };
      }
      if (prop === 'use') {
        return (subModule: (c: Container<TDeps>) => Container<TDeps>) => {
          const nextProxy = subModule(wrapContainerForModule(target, claimed, moduleName));
          return wrapContainerForModule(unwrapRawContainer(nextProxy), claimed, moduleName);
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

// Installs a bounded context module onto a container while enforcing unique DI token ownership across all tokens
export function installBoundedContextModule<
  TCurrent extends CoreWithBusDeps,
  TProvides extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
>(
  container: Container<TCurrent>,
  context: BoundedContextBuilder<TProvides>,
): Container<TCurrent & TProvides> {
  const baseRaw = unwrapRawContainer(container as unknown as Container<CoreWithBusDeps>);
  let claimed = claimedTokensByContainer.get(baseRaw as unknown as object);
  if (!claimed) {
    claimed = new Map<string, string>();
    claimedTokensByContainer.set(baseRaw as unknown as object, claimed);
  }

  // Wrap the raw container for this module only, execute registrations once, and unwrap the clean container
  const trackedBase = wrapContainerForModule(baseRaw, claimed, context.name);
  const nextProxy = trackedBase.use(context.module);
  const nextRaw = unwrapRawContainer(nextProxy);
  claimedTokensByContainer.set(nextRaw as unknown as object, claimed);
  return nextRaw as unknown as Container<TCurrent & TProvides>;
}

// Factory helper defining a type-safe bounded context module descriptor
export function defineBoundedContext<
  TProvides extends Record<string, Spec<unknown, 'singleton' | 'scoped'>>,
>(definition: BoundedContextBuilder<TProvides>): BoundedContextBuilder<TProvides> {
  return definition;
}
