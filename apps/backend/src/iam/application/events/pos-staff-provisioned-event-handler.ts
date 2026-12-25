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
import { normalizeStaffIdProofs } from '@/iam/domain/staff-access-policy';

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
    const [s1, s2, s3, s4, s5] = normalizeStaffIdProofs(p.idProofs);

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
            fullName: p.fullName,
            preferredName: p.preferredName,
            username: p.username,
            email: p.email,
            primaryPhone: p.primaryPhone,
            secondaryPhone: p.secondaryPhone,
            whatsappNumber: p.whatsappNumber,
            passwordHash: p.passwordHash,
            staffCode: p.staffCode,
            pinHash: p.pinHash,
            roleId: p.roleId,
            primaryAddress: p.primaryAddress,
            secondaryAddress: p.secondaryAddress,
            avatarUrl: p.avatarUrl,
            idProofName1: s1?.name ?? null,
            idProofValue1: s1?.value ?? null,
            idProofName2: s2?.name ?? null,
            idProofValue2: s2?.value ?? null,
            idProofName3: s3?.name ?? null,
            idProofValue3: s3?.value ?? null,
            idProofName4: s4?.name ?? null,
            idProofValue4: s4?.value ?? null,
            idProofName5: s5?.name ?? null,
            idProofValue5: s5?.value ?? null,
            designation: p.designation,
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .onConflictDoNothing([
            BrandStaffTable.cols.id,
          ])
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
