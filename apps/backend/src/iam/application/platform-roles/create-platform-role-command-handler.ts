import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import type { PlatformPermission } from '@/core/domain/shared-types';
import { PlatformRoleAggregate } from '@/iam/domain/platform-role-aggregate';

export interface CreatePlatformRoleCommand
  extends Command<{
    readonly roleId: string;
    readonly name: string;
    readonly permissions: PlatformPermission[];
  }> {
  readonly name: string;
  readonly description?: string | null;
  readonly permissions: readonly string[];
}

// Pure event-sourced CommandHandler emitting PlatformRoleCreated via DomainEventCommitter
export class CreatePlatformRoleCommandHandler
  implements
    CommandHandler<
      CreatePlatformRoleCommand,
      {
        readonly roleId: string;
        readonly name: string;
        readonly permissions: PlatformPermission[];
      }
    >
{
  private readonly committer: DomainEventCommitter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreatePlatformRoleCommand): Promise<
    Result<{
      readonly roleId: string;
      readonly name: string;
      readonly permissions: PlatformPermission[];
    }>
  > {
    const perm = this.authz.assertPermission('platform:role:create');
    if (!perm.ok) return perm;

    const roleId = crypto.randomUUID();
    const roleRes = PlatformRoleAggregate.createCustom(
      roleId,
      {
        name: cmd.name,
        description: cmd.description,
        permissions: cmd.permissions,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
      },
    );
    if (!roleRes.ok) return roleRes;

    const delegateCheck = this.authz.assertCanDelegate(roleRes.value.snapshot.permissions);
    if (!delegateCheck.ok) return delegateCheck;

    await this.committer.commit(roleRes.value);
    const snap = roleRes.value.snapshot;
    return ok({
      roleId: snap.id,
      name: snap.name,
      permissions: snap.permissions,
    });
  }
}
