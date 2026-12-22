import {
  ProcessedEventTable,
  StaffRolePermissionTable,
  StaffRoleTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { StaffRoleDeletedPayload } from '@/iam/domain/iam-events';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

// Idempotent read-model EventHandler soft-deleting StaffRole & StaffRolePermission rows on StaffRoleDeleted
export class StaffRoleDeletedEventHandler implements EventHandler<StaffRoleDeletedPayload> {
  public static readonly CONSUMER_NAME = 'StaffRoleDeletedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly permissionCache: RolePermissionCache;

  constructor(uow: UnitOfWork, permissionCache: RolePermissionCache) {
    this.uow = uow;
    this.permissionCache = permissionCache;
  }

  async execute(event: DomainEvent<StaffRoleDeletedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const rpCols = StaffRolePermissionTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      StaffRoleDeletedEventHandler.CONSUMER_NAME,
    );

    const committed = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffRoleDeletedEventHandler.CONSUMER_NAME,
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

      await tx.execute(sqlSoftDelete(StaffRoleTable, p.roleId, event.metadata.actorId));
      return true;
    });

    if (committed) {
      await this.permissionCache.invalidateRole(p.roleId);
    }
  }
}
