import {
  BrandStaffTable,
  ProcessedEventTable,
  StaffBranchAssignmentTable,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { EffectivePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { StaffOffboardedPayload } from '@/iam/domain/iam-events';

// Persistence projection soft-deleting BrandStaff & branch assignments when StaffOffboarded is committed
export class StaffOffboardedEventHandler implements EventHandler<StaffOffboardedPayload> {
  public static readonly CONSUMER_NAME = 'StaffOffboardedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly store: EffectivePermissionStore;

  constructor(uow: UnitOfWork, store: EffectivePermissionStore) {
    this.uow = uow;
    this.store = store;
  }

  async execute(event: DomainEvent<StaffOffboardedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const aCols = StaffBranchAssignmentTable.cols;
    const claimId = consumerScopedEventId(event.eventId, StaffOffboardedEventHandler.CONSUMER_NAME);

    const branchIds = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffOffboardedEventHandler.CONSUMER_NAME,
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

      const assignments = await tx.queryMany(
        sqlSelect(StaffBranchAssignmentTable)
          .select([
            aCols.id,
            aCols.branchId,
          ])
          .whereEq(aCols.staffId, p.staffId)
          .activeOnly()
          .compile(),
      );

      for (const row of assignments) {
        await tx.execute(sqlSoftDelete(StaffBranchAssignmentTable, row.id, event.metadata.actorId));
      }

      await tx.execute(sqlSoftDelete(BrandStaffTable, p.staffId, event.metadata.actorId));
      return assignments.map((row) => row.branchId);
    });

    if (branchIds) {
      for (const branchId of branchIds) {
        await this.store.invalidateStaffBranch(p.staffId, branchId);
      }
    }
  }
}
