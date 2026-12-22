import type { Permission } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Command, CommandHandler, Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError, err, type Result } from '@/core/domain/result';
import type { AppLogger } from '@/logger';

// Decorator measuring command execution latency and logging lifecycle boundaries
export class LoggingCommandHandlerDecorator<TCommand extends Command<TData>, TData = void>
  implements CommandHandler<TCommand, TData>
{
  private readonly inner: CommandHandler<TCommand, TData>;
  private readonly commandName: string;
  private readonly log: AppLogger;

  constructor(inner: CommandHandler<TCommand, TData>, commandName: string, log: AppLogger) {
    this.inner = inner;
    this.commandName = commandName;
    this.log = log;
  }

  async execute(command: TCommand): Promise<Result<TData>> {
    const start = performance.now();
    this.log.info`Executing command: ${this.commandName}`;
    try {
      const result = await this.inner.execute(command);
      const durationMs = (performance.now() - start).toFixed(2);
      this.log.info`Completed command: ${this.commandName} in ${durationMs}ms`;
      return result;
    } catch (error) {
      const durationMs = (performance.now() - start).toFixed(2);
      this.log.info`Failed command: ${this.commandName} after ${durationMs}ms`;
      throw error;
    }
  }
}

// Decorator enforcing required PBAC permission (or elevated JIT support scope for PLATFORM_STAFF) before running a command
export class AuthorizingCommandHandlerDecorator<TCommand extends Command<TData>, TData = void>
  implements CommandHandler<TCommand, TData>
{
  private readonly inner: CommandHandler<TCommand, TData>;
  private readonly authz: AuthorizationPolicy;
  private readonly requiredPermission: Permission;
  private readonly elevatedPermission?: Permission;

  constructor(
    inner: CommandHandler<TCommand, TData>,
    authz: AuthorizationPolicy,
    requiredPermission: Permission,
    elevatedPermission?: Permission,
  ) {
    this.inner = inner;
    this.authz = authz;
    this.requiredPermission = requiredPermission;
    this.elevatedPermission = elevatedPermission;
  }

  async execute(command: TCommand): Promise<Result<TData>> {
    const targetPermission =
      this.authz.isPlatformAdmin() && this.elevatedPermission
        ? this.elevatedPermission
        : this.requiredPermission;
    const check = this.authz.assertPermission(targetPermission);
    if (!check.ok) {
      return err(check.error);
    }
    return this.inner.execute(command);
  }
}

// Decorator enforcing required PBAC permission (or elevated JIT support scope for PLATFORM_STAFF) before running a query
export class AuthorizingQueryHandlerDecorator<TQuery extends Query<TResult>, TResult>
  implements QueryHandler<TQuery, TResult>
{
  private readonly inner: QueryHandler<TQuery, TResult>;
  private readonly authz: AuthorizationPolicy;
  private readonly requiredPermission: Permission;
  private readonly elevatedPermission?: Permission;

  constructor(
    inner: QueryHandler<TQuery, TResult>,
    authz: AuthorizationPolicy,
    requiredPermission: Permission,
    elevatedPermission?: Permission,
  ) {
    this.inner = inner;
    this.authz = authz;
    this.requiredPermission = requiredPermission;
    this.elevatedPermission = elevatedPermission;
  }

  async execute(query: TQuery): Promise<TResult> {
    const targetPermission =
      this.authz.isPlatformAdmin() && this.elevatedPermission
        ? this.elevatedPermission
        : this.requiredPermission;
    const check = this.authz.assertPermission(targetPermission);
    if (!check.ok) {
      throw new DomainError(check.error.code, check.error.message, 403);
    }
    return this.inner.execute(query);
  }
}
