import {
  BrandStaffTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { PosStaffProfileUpdatedPayload } from '@/iam/domain/iam-events';
import { normalizeStaffIdProofs } from '@/iam/domain/staff-access-policy';

// Idempotent read-model EventHandler projecting PosStaffProfileUpdated onto BrandStaff
export class PosStaffProfileUpdatedEventHandler
  implements EventHandler<PosStaffProfileUpdatedPayload>
{
  public static readonly CONSUMER_NAME = 'PosStaffProfileUpdatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PosStaffProfileUpdatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const sCols = BrandStaffTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PosStaffProfileUpdatedEventHandler.CONSUMER_NAME,
    );
    const [s1, s2, s3, s4, s5] = normalizeStaffIdProofs(p.idProofs);

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PosStaffProfileUpdatedEventHandler.CONSUMER_NAME,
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
        sqlUpdate(BrandStaffTable)
          .set({
            fullName: p.fullName,
            preferredName: p.preferredName,
            email: p.email,
            primaryPhone: p.primaryPhone,
            secondaryPhone: p.secondaryPhone,
            whatsappNumber: p.whatsappNumber,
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
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(sCols.id, p.staffId)
          .whereEq(sCols.brandId, p.brandId)
          .whereNull(sCols.deletedAt)
          .compile(),
      );
    });
  }
}
