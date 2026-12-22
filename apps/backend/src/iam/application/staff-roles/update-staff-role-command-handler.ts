import type { TenantPermission } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { StaffRoleAggregate, sanitizeTenantPermissions } from '@/iam/domain/staff-role-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface UpdateStaffRoleCommand extends Command {
  readonly roleId: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly permissions: readonly TenantPermission[];
}

// Rehydrate -> StaffRoleAggregate.updateCustom -> StaffRoleUpdated -> DomainEventCommitter
export class UpdateStaffRoleCommandHandler implements CommandHandler<UpdateStaffRoleCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: IamLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: IamLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateStaffRoleCommand): Promise<Result<void>> {
    // Load v0 baseline for seeded/projected roles and replay PgEventStore events
    const baseline = await this.lookup.loadStaffRoleBaseline(cmd.roleId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.roleId,
      StaffRoleAggregate.empty,
      baseline,
    );
    if (!aggregate || aggregate.snapshot.isDeleted) {
      return err(new DomainError('ROLE_NOT_FOUND', `Role ${cmd.roleId} not found.`, 404));
    }

    const access = this.authz.assertBrandAccess(aggregate.snapshot.brandId, 'staff:roles:manage');
    if (!access.ok) return access;

    const cleanPerms = sanitizeTenantPermissions(cmd.permissions);
    if (cleanPerms.length === 0) {
      return err(new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.'));
    }

    const delegateCheck = this.authz.assertCanDelegate(cleanPerms);
    if (!delegateCheck.ok) return delegateCheck;

    if (cmd.name !== undefined) {
      const cleanName = cmd.name.trim().toUpperCase();
      if (cleanName !== aggregate.snapshot.name) {
        const dup = await this.lookup.isRoleNameTaken(aggregate.snapshot.brandId, cleanName);
        if (dup) {
          return err(
            new DomainError(
              'ROLE_EXISTS',
              `Role "${cleanName}" already exists in this brand.`,
              409,
            ),
          );
        }
      }
    }

    const updateRes = aggregate.updateCustom(
      {
        name: cmd.name,
        description: cmd.description,
        permissions: cleanPerms,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: aggregate.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    // Commit StaffRoleUpdated event & notify StaffRoleUpdatedEventHandler
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
