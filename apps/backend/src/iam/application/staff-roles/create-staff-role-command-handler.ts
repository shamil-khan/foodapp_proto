import * as crypto from 'node:crypto';
import type { TenantPermission } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { StaffRoleAggregate, sanitizeTenantPermissions } from '@/iam/domain/staff-role-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface CreateStaffRoleResult {
  readonly roleId: string;
  readonly name: string;
  readonly permissions: TenantPermission[];
}

export interface CreateStaffRoleCommand extends Command<CreateStaffRoleResult> {
  readonly brandId: string;
  readonly name: string;
  readonly description?: string;
  readonly permissions: readonly TenantPermission[];
}

// CommandHandler -> StaffRoleAggregate -> StaffRoleCreated -> DomainEventCommitter
export class CreateStaffRoleCommandHandler
  implements CommandHandler<CreateStaffRoleCommand, CreateStaffRoleResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: IamLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: IamLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateStaffRoleCommand): Promise<Result<CreateStaffRoleResult>> {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'staff:roles:manage');
    if (!access.ok) return access;

    const cleanName = cmd.name.trim().toUpperCase();
    const cleanPerms = sanitizeTenantPermissions(cmd.permissions);
    if (cleanPerms.length === 0) {
      return err(new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.'));
    }

    // Prevent privilege escalation: caller cannot grant rights they do not hold
    const delegateCheck = this.authz.assertCanDelegate(cleanPerms);
    if (!delegateCheck.ok) return delegateCheck;

    if (await this.lookup.isRoleNameTaken(cmd.brandId, cleanName)) {
      return err(
        new DomainError('ROLE_EXISTS', `Role "${cleanName}" already exists in this brand.`, 409),
      );
    }

    const roleId = crypto.randomUUID();
    const roleRes = StaffRoleAggregate.createCustom(
      roleId,
      {
        brandId: cmd.brandId,
        name: cmd.name,
        description: cmd.description,
        permissions: cleanPerms,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!roleRes.ok) return roleRes;

    // Commit StaffRoleCreated event & notify StaffRoleCreatedEventHandler
    await this.committer.commit(roleRes.value);
    return ok({
      roleId: roleRes.value.id,
      name: cleanName,
      permissions: cleanPerms,
    });
  }
}
