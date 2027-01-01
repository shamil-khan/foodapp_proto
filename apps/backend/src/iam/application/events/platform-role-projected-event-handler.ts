import {
  type DbExecutor,
  PlatformStaffRolePermissionTable,
  PlatformStaffRoleTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
  UserTable,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PlatformRolePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { PlatformStaffRoleAssignedPayload } from '@/iam/domain/iam-events';
import type {
  PlatformRoleCreatedPayload,
  PlatformRoleDeletedPayload,
  PlatformRoleUpdatedPayload,
} from '@/iam/domain/platform-role-aggregate';

type PlatformRoleLifecyclePayload =
  | PlatformRoleCreatedPayload
  | PlatformRoleUpdatedPayload
  | PlatformRoleDeletedPayload
  | PlatformStaffRoleAssignedPayload;

// Idempotent read-model EventHandler projecting platform role lifecycle & assignments onto PostgreSQL
export class PlatformRoleProjectedEventHandler
  implements EventHandler<PlatformRoleLifecyclePayload>
{
  public static readonly CONSUMER_NAME = 'PlatformRoleProjectedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly cache: PlatformRolePermissionStore;

  constructor(uow: UnitOfWork, cache: PlatformRolePermissionStore) {
    this.uow = uow;
    this.cache = cache;
  }

  private async replaceRolePermissions(
    tx: DbExecutor,
    roleId: string,
    permissions: readonly string[],
    actorId: string,
  ): Promise<void> {
    const rpCols = PlatformStaffRolePermissionTable.cols;
    const oldPerms = await tx.queryMany(
      sqlSelect(PlatformStaffRolePermissionTable)
        .select([
          rpCols.id,
        ])
        .whereEq(rpCols.platformStaffRoleId, roleId)
        .activeOnly()
        .compile(),
    );
    for (const row of oldPerms) {
      await tx.execute(sqlSoftDelete(PlatformStaffRolePermissionTable, row.id, actorId));
    }
    for (const perm of permissions) {
      await tx.execute(
        sqlInsert(PlatformStaffRolePermissionTable)
          .values({
            platformStaffRoleId: roleId,
            permission: perm,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    }
  }

  private async projectEvent(
    tx: DbExecutor,
    event: DomainEvent<PlatformRoleLifecyclePayload>,
  ): Promise<string | null> {
    const actorId = event.metadata.actorId;
    if (event.eventType === 'PlatformRoleCreated') {
      const p = event.payload as PlatformRoleCreatedPayload;
      await tx.execute(
        sqlInsert(PlatformStaffRoleTable)
          .values({
            id: p.roleId,
            name: p.name,
            description: p.description,
            isSystemRole: false,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
      await this.replaceRolePermissions(tx, p.roleId, p.permissions, actorId);
      return p.roleId;
    }

    if (event.eventType === 'PlatformRoleUpdated') {
      const p = event.payload as PlatformRoleUpdatedPayload;
      await tx.execute(
        sqlUpdate(PlatformStaffRoleTable)
          .set({
            name: p.name,
            description: p.description,
          })
          .withAuditBump(actorId)
          .whereEq(PlatformStaffRoleTable.cols.id, p.roleId)
          .whereNull(PlatformStaffRoleTable.cols.deletedAt)
          .compile(),
      );
      await this.replaceRolePermissions(tx, p.roleId, p.permissions, actorId);
      return p.roleId;
    }

    if (event.eventType === 'PlatformRoleDeleted') {
      const p = event.payload as PlatformRoleDeletedPayload;
      await this.replaceRolePermissions(tx, p.roleId, [], actorId);
      await tx.execute(sqlSoftDelete(PlatformStaffRoleTable, p.roleId, actorId));
      return p.roleId;
    }

    if (event.eventType === 'PlatformStaffRoleAssigned') {
      const p = event.payload as PlatformStaffRoleAssignedPayload;
      await tx.execute(
        sqlUpdate(UserTable)
          .set({
            platformStaffRoleId: p.platformStaffRoleId,
          })
          .withAuditBump(actorId)
          .whereEq(UserTable.cols.id, p.userId)
          .compile(),
      );
      return p.platformStaffRoleId;
    }

    return null;
  }

  async execute(event: DomainEvent<PlatformRoleLifecyclePayload>): Promise<void> {
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PlatformRoleProjectedEventHandler.CONSUMER_NAME,
    );

    const invalidatedRoleId = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PlatformRoleProjectedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return null;
      return this.projectEvent(tx, event);
    });

    if (invalidatedRoleId) {
      await this.cache.invalidatePlatformRole(invalidatedRoleId);
    }
  }
}
