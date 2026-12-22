import {
  ProcessedEventTable,
  StaffRolePermissionTable,
  StaffRoleTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { StaffRoleUpdatedPayload } from '@/iam/domain/iam-events';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

// Idempotent read-model EventHandler projecting StaffRoleUpdated & invalidating Redis role cache
export class StaffRoleUpdatedEventHandler implements EventHandler<StaffRoleUpdatedPayload> {
  public static readonly CONSUMER_NAME = 'StaffRoleUpdatedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly permissionCache: RolePermissionCache;

  constructor(uow: UnitOfWork, permissionCache: RolePermissionCache) {
    this.uow = uow;
    this.permissionCache = permissionCache;
  }

  async execute(event: DomainEvent<StaffRoleUpdatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const rCols = StaffRoleTable.cols;
    const rpCols = StaffRolePermissionTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      StaffRoleUpdatedEventHandler.CONSUMER_NAME,
    );

    const committed = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffRoleUpdatedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return false;

      if (p.name !== undefined || p.description !== undefined) {
        await tx.execute(
          sqlUpdate(StaffRoleTable)
            .set({
              name: p.name,
              description: p.description,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(rCols.id, p.roleId)
            .whereNull(rCols.deletedAt)
            .compile(),
        );
      }

      if (p.permissions) {
        const currentPerms = await tx.queryMany(
          sqlSelect(StaffRolePermissionTable)
            .select([
              rpCols.id,
            ])
            .whereEq(rpCols.staffRoleId, p.roleId)
            .activeOnly()
            .compile(),
        );
        for (const row of currentPerms) {
          await tx.execute(sqlSoftDelete(StaffRolePermissionTable, row.id, event.metadata.actorId));
        }
        for (const perm of p.permissions) {
          await tx.execute(
            sqlInsert(StaffRolePermissionTable)
              .values({
                staffRoleId: p.roleId,
                permission: perm,
                createdBy: event.metadata.actorId,
                updatedBy: event.metadata.actorId,
              })
              .compile(),
          );
        }
      }

      return true;
    });

    if (committed) {
      await this.permissionCache.invalidateRole(p.roleId);
    }
  }
}
