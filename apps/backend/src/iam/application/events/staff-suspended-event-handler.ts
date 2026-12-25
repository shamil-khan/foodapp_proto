import {
  BrandStaffTable,
  ProcessedEventTable,
  StaffBranchAssignmentTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { EffectivePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { StaffSuspendedPayload } from '@/iam/domain/iam-events';

export class StaffSuspendedEventHandler implements EventHandler<StaffSuspendedPayload> {
  public static readonly CONSUMER_NAME = 'StaffSuspendedEventHandler';
  private readonly uow: UnitOfWork;
  private readonly store: EffectivePermissionStore;

  constructor(uow: UnitOfWork, store: EffectivePermissionStore) {
    this.uow = uow;
    this.store = store;
  }

  async execute(event: DomainEvent<StaffSuspendedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const sCols = BrandStaffTable.cols;
    const aCols = StaffBranchAssignmentTable.cols;
    const claimId = consumerScopedEventId(event.eventId, StaffSuspendedEventHandler.CONSUMER_NAME);

    const branchIds = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffSuspendedEventHandler.CONSUMER_NAME,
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

      await tx.execute(
        sqlUpdate(BrandStaffTable)
          .set({
            suspendedAt: new Date(p.suspendedAt),
            suspendedBy: p.suspendedByActorId,
            suspensionReason: p.suspensionReason,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(sCols.id, p.staffId)
          .whereEq(sCols.brandId, p.brandId)
          .whereNull(sCols.deletedAt)
          .compile(),
      );

      const assignments = await tx.queryMany(
        sqlSelect(StaffBranchAssignmentTable)
          .select([
            aCols.branchId,
          ])
          .whereEq(aCols.staffId, p.staffId)
          .activeOnly()
          .compile(),
      );
      return assignments.map((row) => row.branchId);
    });

    if (branchIds) {
      for (const branchId of branchIds) {
        await this.store.invalidateStaffBranch(p.staffId, branchId);
      }
    }
  }
}
