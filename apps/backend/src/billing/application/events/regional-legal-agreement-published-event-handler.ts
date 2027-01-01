import {
  ProcessedEventTable,
  RegionalLegalAgreementTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { RegionalLegalAgreementPublishedPayload } from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model projector superseding prior agreement versions and inserting the new published version
export class RegionalLegalAgreementPublishedEventHandler
  implements EventHandler<RegionalLegalAgreementPublishedPayload>
{
  public static readonly CONSUMER_NAME = 'RegionalLegalAgreementPublishedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<RegionalLegalAgreementPublishedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const aCols = RegionalLegalAgreementTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      RegionalLegalAgreementPublishedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: RegionalLegalAgreementPublishedEventHandler.CONSUMER_NAME,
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
        sqlUpdate(RegionalLegalAgreementTable)
          .set({
            isActive: false,
            supersededAt: new Date(),
          })
          .withAuditBump(actorId)
          .whereEq(aCols.countryCode, p.countryCode)
          .whereEq(aCols.agreementType, p.agreementType)
          .whereEq(aCols.isActive, true)
          .whereNull(aCols.deletedAt)
          .compile(),
      );

      await tx.execute(
        sqlInsert(RegionalLegalAgreementTable)
          .values({
            id: p.agreementId,
            countryCode: p.countryCode,
            agreementType: p.agreementType,
            version: p.version,
            locale: p.locale,
            title: p.title,
            summaryOfChanges: p.summaryOfChanges,
            contentMarkdown: p.contentMarkdown,
            contentSha256: p.contentSha256,
            governingLawJurisdiction: p.governingLawJurisdiction,
            disputeResolutionVenue: p.disputeResolutionVenue,
            feeChangeNoticeDays: p.feeChangeNoticeDays,
            deactivationNoticeDays: p.deactivationNoticeDays,
            payoutHoldMaxDays: p.payoutHoldMaxDays,
            requiresExplicitScrollToBottom: p.requiresExplicitScrollToBottom,
            effectiveFrom: new Date(p.effectiveFrom),
            publishedByUserId: p.publishedByUserId,
            approvedByLegalUserId: p.publishedByUserId,
            isActive: true,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );
    });
  }
}
