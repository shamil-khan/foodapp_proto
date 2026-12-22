import {
  ProcessedEventTable,
  StaffBranchAssignmentTable,
  StaffDirectPermissionTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { StaffBranchAccessAssignedPayload } from '@/iam/domain/iam-events';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

// Idempotent read-model EventHandler projecting StaffBranchAccessAssigned & invalidating Redis permission cache
export class StaffBranchAccessAssignedEventHandler
  implements EventHandler<StaffBranchAccessAssignedPayload>
{
  public static readonly CONSUMER_NAME = 'StaffBranchAccessAssignedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly permissionCache: RolePermissionCache;

  constructor(uow: UnitOfWork, permissionCache: RolePermissionCache) {
    this.uow = uow;
    this.permissionCache = permissionCache;
  }

  async execute(event: DomainEvent<StaffBranchAccessAssignedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const aCols = StaffBranchAssignmentTable.cols;
    const dpCols = StaffDirectPermissionTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      StaffBranchAccessAssignedEventHandler.CONSUMER_NAME,
    );

    const committed = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffBranchAccessAssignedEventHandler.CONSUMER_NAME,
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

      if (p.isPrimary) {
        await tx.execute(
          sqlUpdate(StaffBranchAssignmentTable)
            .set({
              isPrimary: false,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(aCols.staffId, p.staffId)
            .whereNull(aCols.deletedAt)
            .compile(),
        );
      }

      const existing = await tx.queryOne(
        sqlSelect(StaffBranchAssignmentTable)
          .select([
            aCols.id,
          ])
          .whereEq(aCols.staffId, p.staffId)
          .whereEq(aCols.branchId, p.branchId)
          .activeOnly()
          .compile(),
      );

      if (existing) {
        await tx.execute(
          sqlUpdate(StaffBranchAssignmentTable)
            .set({
              staffRoleId: p.roleId,
              isPrimary: p.isPrimary,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(aCols.id, existing.id)
            .whereNull(aCols.deletedAt)
            .compile(),
        );
      } else {
        await tx.execute(
          sqlInsert(StaffBranchAssignmentTable)
            .values({
              staffId: p.staffId,
              branchId: p.branchId,
              staffRoleId: p.roleId,
              isPrimary: p.isPrimary ?? false,
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );
      }

      const oldDirect = await tx.queryMany(
        sqlSelect(StaffDirectPermissionTable)
          .select([
            dpCols.id,
          ])
          .whereEq(dpCols.staffId, p.staffId)
          .whereEq(dpCols.branchId, p.branchId)
          .activeOnly()
          .compile(),
      );
      for (const row of oldDirect) {
        await tx.execute(sqlSoftDelete(StaffDirectPermissionTable, row.id, event.metadata.actorId));
      }

      for (const rule of p.directRules) {
        await tx.execute(
          sqlInsert(StaffDirectPermissionTable)
            .values({
              staffId: p.staffId,
              branchId: p.branchId,
              permission: rule.permission,
              effect: rule.effect,
              reason: rule.reason ?? null,
              validFrom: rule.validFrom ? new Date(rule.validFrom) : null,
              expiresAt: rule.expiresAt ? new Date(rule.expiresAt) : null,
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );
      }

      return true;
    });

    if (committed) {
      await this.permissionCache.invalidateStaffBranch(p.staffId, p.branchId);
    }
  }
}
