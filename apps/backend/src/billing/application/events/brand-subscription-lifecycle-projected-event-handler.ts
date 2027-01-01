import {
  BillingComplianceAuditLogTable,
  BrandSubscriptionTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  CustomQuoteActivatedPayload,
  MandatoryNoticeIssuedPayload,
} from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

type SubscriptionLifecyclePayload = CustomQuoteActivatedPayload | MandatoryNoticeIssuedPayload;

// Idempotent read-model projector syncing BrandSubscriptionTable & ComplianceAuditLog on quote/notice events
export class BrandSubscriptionLifecycleProjectedEventHandler
  implements EventHandler<SubscriptionLifecyclePayload>
{
  public static readonly CONSUMER_NAME = 'BrandSubscriptionLifecycleProjectedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<SubscriptionLifecyclePayload>): Promise<void> {
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const sCols = BrandSubscriptionTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandSubscriptionLifecycleProjectedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandSubscriptionLifecycleProjectedEventHandler.CONSUMER_NAME,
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

      if (event.eventType === 'CustomQuoteActivated') {
        const p = event.payload as CustomQuoteActivatedPayload;
        await tx.execute(
          sqlUpdate(BrandSubscriptionTable)
            .set({
              lockedMonthlyBaseFee: p.lockedMonthlyBaseFee,
              lockedCommissionRatePercent: p.lockedCommissionRatePercent,
              lockedFreeTurnoverShieldAmount: p.lockedFreeTurnoverShieldAmount,
              commitmentEndsAt: new Date(p.commitmentEndsAt),
              subscriptionStatus: 'ACTIVE',
            })
            .withAuditBump(actorId)
            .whereEq(sCols.id, p.subscriptionId)
            .compile(),
        );
        await tx.execute(
          sqlInsert(BillingComplianceAuditLogTable)
            .values({
              brandId: p.brandId,
              subscriptionId: p.subscriptionId,
              eventType: 'CUSTOM_QUOTE_ACTIVATED',
              actorId,
              actorSource: 'PLATFORM_STAFF',
              reason: p.auditReason,
            })
            .compile(),
        );
        return;
      }

      if (event.eventType === 'MandatoryNoticeIssued') {
        const p = event.payload as MandatoryNoticeIssuedPayload;
        await tx.execute(
          sqlUpdate(BrandSubscriptionTable)
            .set({
              subscriptionStatus: 'NOTICE_PERIOD',
              noticeEffectiveAt: new Date(p.noticeEffectiveAt),
            })
            .withAuditBump(actorId)
            .whereEq(sCols.id, p.subscriptionId)
            .compile(),
        );
        await tx.execute(
          sqlInsert(BillingComplianceAuditLogTable)
            .values({
              brandId: p.brandId,
              subscriptionId: p.subscriptionId,
              eventType: `MANDATORY_${p.noticeType}_NOTICE_ISSUED`,
              noticeDaysApplied: p.noticeDaysApplied,
              noticeEffectiveAt: new Date(p.noticeEffectiveAt),
              actorId,
              actorSource: 'PLATFORM_STAFF',
              reason: p.reason,
            })
            .compile(),
        );
      }
    });
  }
}
