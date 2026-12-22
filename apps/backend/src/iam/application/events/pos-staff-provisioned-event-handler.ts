import {
  BrandStaffTable,
  ProcessedEventTable,
  StaffBranchAssignmentTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PosStaffProvisionedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting PosStaffProvisioned onto BrandStaff & StaffBranchAssignment
export class PosStaffProvisionedEventHandler implements EventHandler<PosStaffProvisionedPayload> {
  public static readonly CONSUMER_NAME = 'PosStaffProvisionedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PosStaffProvisionedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PosStaffProvisionedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PosStaffProvisionedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      await tx.execute(
        sqlInsert(BrandStaffTable)
          .values({
            id: p.staffId,
            brandId: p.brandId,
            name: p.name,
            username: p.username,
            staffCode: p.staffCode,
            pinHash: p.pinHash,
            passwordHash: p.passwordHash,
            roleId: p.roleId,
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );

      await tx.execute(
        sqlInsert(StaffBranchAssignmentTable)
          .values({
            staffId: p.staffId,
            branchId: p.branchId,
            staffRoleId: p.roleId,
            isPrimary: true,
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );
    });
  }
}
