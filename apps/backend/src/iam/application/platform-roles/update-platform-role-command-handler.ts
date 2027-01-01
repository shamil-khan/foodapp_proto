import { PlatformStaffRolePermissionTable, PlatformStaffRoleTable, sqlSelect } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import {
  PlatformRoleAggregate,
  sanitizePlatformPermissions,
} from '@/iam/domain/platform-role-aggregate';

export interface UpdatePlatformRoleCommand extends Command {
  readonly roleId: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly permissions: readonly string[];
}

// Pure event-sourced CommandHandler emitting PlatformRoleUpdated via DomainEventCommitter
export class UpdatePlatformRoleCommandHandler implements CommandHandler<UpdatePlatformRoleCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    readRepo: ReadRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdatePlatformRoleCommand): Promise<Result<void>> {
    const perm = this.authz.assertPermission('platform:role:update');
    if (!perm.ok) return perm;

    const rCols = PlatformStaffRoleTable.cols;
    const rpCols = PlatformStaffRolePermissionTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(PlatformStaffRoleTable).whereEq(rCols.id, cmd.roleId).activeOnly().compile(),
    );
    if (!row) {
      return err(new DomainError('PLATFORM_ROLE_NOT_FOUND', 'Platform role not found.', 404));
    }

    const existingPermRows = await this.readRepo.findMany(
      sqlSelect(PlatformStaffRolePermissionTable)
        .select([
          rpCols.permission,
        ])
        .whereEq(rpCols.platformStaffRoleId, row.id)
        .activeOnly()
        .compile(),
    );

    let agg = await this.rehydrator.rehydrate(row.id, PlatformRoleAggregate.empty);
    if (!agg) {
      agg = PlatformRoleAggregate.fromSnapshot(row.id, {
        id: row.id,
        name: row.name,
        description: row.description,
        isSystemRole: row.isSystemRole,
        permissions: sanitizePlatformPermissions(existingPermRows.map((p) => p.permission)),
        isDeleted: false,
      });
    }

    const updateRes = agg.updateCustom(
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
    if (!updateRes.ok) return updateRes;

    const delegateCheck = this.authz.assertCanDelegate(agg.snapshot.permissions);
    if (!delegateCheck.ok) return delegateCheck;

    await this.committer.commit(agg);
    return ok(undefined);
  }
}
