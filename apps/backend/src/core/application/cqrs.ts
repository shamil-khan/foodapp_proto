import type { Permission } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import {
  AuthorizingCommandHandlerDecorator,
  AuthorizingQueryHandlerDecorator,
  LoggingCommandHandlerDecorator,
} from '@/core/application/cqrs-decorators';
import type { DomainError, Result } from '@/core/domain/result';
import { CoreConfigurationError, InfrastructureError } from '@/core/errors';
import type { AppLogger } from '@/logger';

export interface Command<TData = void> {
  readonly _resultType?: Result<TData>;
}

export interface Query<TResult> {
  readonly _resultType?: TResult;
}

export interface CommandHandler<in TCommand extends Command<TData>, TData = void> {
  execute(command: TCommand): Promise<Result<TData>>;
}

export interface QueryHandler<in TQuery extends Query<TResult>, TResult> {
  execute(query: TQuery): Promise<TResult>;
}

export interface ExecutionAuthOptions {
  readonly requiredPermission?: Permission;
  readonly elevatedPermission?: Permission;
}

// Type-safe command & query specification contracts augmented per bounded context
export interface CommandSpec<TCmd extends Command<unknown>, TRes> {
  readonly command: TCmd;
  readonly result: TRes;
}

export interface QuerySpec<TQry extends Query<TRes>, TRes> {
  readonly query: TQry;
  readonly result: TRes;
}

// Declaration-merged by each bounded context's DI module or slice
// biome-ignore lint/suspicious/noEmptyInterface: augmented via module declaration merging
export interface AppCommandMap {}

// Declaration-merged by each bounded context's di/<ctx>-tokens.ts
// biome-ignore lint/suspicious/noEmptyInterface: augmented via module declaration merging
export interface AppQueryMap {}

export type KnownCommandName = keyof AppCommandMap & string;

export type KnownQueryName = keyof AppQueryMap & string;

type StoredCommandHandler = CommandHandler<never, unknown>;

type StoredQueryHandler = QueryHandler<never, unknown>;

export interface CommandBus {
  register<K extends KnownCommandName>(
    commandName: K,
    handler: {
      execute(command: AppCommandMap[K]['command']): Promise<AppCommandMap[K]['result']>;
    },
    options?: ExecutionAuthOptions,
  ): void;
  register<TCommand extends Command<TData>, TData>(
    commandName: string,
    handler: CommandHandler<TCommand, TData>,
    options?: ExecutionAuthOptions,
  ): void;

  dispatch<K extends KnownCommandName>(
    commandName: K,
    command: Omit<AppCommandMap[K]['command'], '_resultType'>,
  ): Promise<AppCommandMap[K]['result']>;
  dispatch<
    TResult extends Result<unknown, DomainError> | unknown,
    TPayload extends object = Record<string, unknown>,
  >(commandName: string, command: TPayload): Promise<TResult>;
}

export interface QueryBus {
  register<K extends KnownQueryName>(
    queryName: K,
    handler: QueryHandler<AppQueryMap[K]['query'], AppQueryMap[K]['result']>,
    options?: ExecutionAuthOptions,
  ): void;
  register<TQuery extends Query<TResult>, TResult>(
    queryName: string,
    handler: QueryHandler<TQuery, TResult>,
    options?: ExecutionAuthOptions,
  ): void;

  ask<K extends KnownQueryName>(
    queryName: K,
    query: Omit<AppQueryMap[K]['query'], '_resultType'>,
  ): Promise<AppQueryMap[K]['result']>;
  ask<TResult, TPayload extends object = Record<string, unknown>>(
    queryName: string,
    query: TPayload,
  ): Promise<TResult>;
}

// In-memory command dispatcher wrapping handlers with optional PBAC, latency logging, and duplicate-registration guard
export class InMemoryCommandBus implements CommandBus {
  private readonly handlers = new Map<string, StoredCommandHandler>();
  private readonly log: AppLogger;
  private readonly authz?: AuthorizationPolicy;

  constructor(log: AppLogger, authz?: AuthorizationPolicy) {
    this.log = log;
    this.authz = authz;
  }

  register<TCommand extends Command<TData>, TData>(
    commandName: string,
    handler: CommandHandler<TCommand, TData>,
    options?: ExecutionAuthOptions,
  ): void {
    // Fail fast if two bounded contexts register the same command name
    if (this.handlers.has(commandName)) {
      throw new CoreConfigurationError(
        'DUPLICATE_COMMAND_HANDLER',
        `Duplicate CommandHandler registration detected for: ${commandName}`,
      );
    }

    let wrapped: CommandHandler<TCommand, TData> = handler;
    if (options?.requiredPermission && this.authz) {
      wrapped = new AuthorizingCommandHandlerDecorator(
        wrapped,
        this.authz,
        options.requiredPermission,
        options.elevatedPermission,
      );
    }
    const decorated = new LoggingCommandHandlerDecorator(wrapped, commandName, this.log);
    this.handlers.set(commandName, decorated);
  }

  async dispatch<TResult, TPayload extends object = Record<string, unknown>>(
    commandName: string,
    command: TPayload,
  ): Promise<TResult> {
    const handler = this.handlers.get(commandName);
    if (!handler) {
      throw new InfrastructureError(
        'UNREGISTERED_COMMAND_HANDLER',
        `No CommandHandler registered for: ${commandName}`,
      );
    }
    return (await (handler as CommandHandler<TPayload, TResult>).execute(command)) as TResult;
  }
}

// In-memory query dispatcher wrapping handlers with optional PBAC authorization and duplicate-registration guard
export class InMemoryQueryBus implements QueryBus {
  private readonly handlers = new Map<string, StoredQueryHandler>();
  private readonly authz?: AuthorizationPolicy;

  constructor(authz?: AuthorizationPolicy) {
    this.authz = authz;
  }

  register<TQuery extends Query<TResult>, TResult>(
    queryName: string,
    handler: QueryHandler<TQuery, TResult>,
    options?: ExecutionAuthOptions,
  ): void {
    // Fail fast if two bounded contexts register the same query name
    if (this.handlers.has(queryName)) {
      throw new CoreConfigurationError(
        'DUPLICATE_QUERY_HANDLER',
        `Duplicate QueryHandler registration detected for: ${queryName}`,
      );
    }

    let wrapped: QueryHandler<TQuery, TResult> = handler;
    if (options?.requiredPermission && this.authz) {
      wrapped = new AuthorizingQueryHandlerDecorator(
        wrapped,
        this.authz,
        options.requiredPermission,
        options.elevatedPermission,
      );
    }
    this.handlers.set(queryName, wrapped);
  }

  async ask<TResult, TPayload extends object = Record<string, unknown>>(
    queryName: string,
    query: TPayload,
  ): Promise<TResult> {
    const handler = this.handlers.get(queryName);
    if (!handler) {
      throw new InfrastructureError(
        'UNREGISTERED_QUERY_HANDLER',
        `No QueryHandler registered for: ${queryName}`,
      );
    }
    return (await (handler as QueryHandler<TPayload, TResult>).execute(query)) as TResult;
  }
}
