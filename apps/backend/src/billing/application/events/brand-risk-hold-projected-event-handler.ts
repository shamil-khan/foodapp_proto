import {
  BillingComplianceAuditLogTable,
  BrandRiskHoldTable,
  BrandSubscriptionTable,
  BrandTable,
  type DbExecutor,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BrandRiskHoldPlacedPayload,
  BrandRiskHoldStatusUpdatedPayload,
} from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

type BrandRiskHoldLifecyclePayload = BrandRiskHoldPlacedPayload | BrandRiskHoldStatusUpdatedPayload;

// Idempotent read-model projector syncing BrandRiskHold, Brand, BrandSubscription & ComplianceAuditLog
export class BrandRiskHoldProjectedEventHandler
  implements EventHandler<BrandRiskHoldLifecyclePayload>
{
  public static readonly CONSUMER_NAME = 'BrandRiskHoldProjectedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  private async countOpenHolds(tx: DbExecutor, brandId: string): Promise<number> {
    const hCols = BrandRiskHoldTable.cols;
    const rows = await tx.queryMany(
      sqlSelect(BrandRiskHoldTable)
        .select([
          hCols.id,
          hCols.status,
        ])
        .whereEq(hCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    return rows.filter(
      (r) => r.status !== 'RESOLVED_CLEARED' && r.status !== 'ESCALATED_DEACTIVATED',
    ).length;
  }

  private async projectPlaced(
    tx: DbExecutor,
    event: DomainEvent<BrandRiskHoldPlacedPayload>,
  ): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const bCols = BrandTable.cols;

    const brand = await tx.queryOne(
      sqlSelect(BrandTable)
        .select([
          bCols.isActiveOverride,
        ])
        .whereEq(bCols.id, p.brandId)
        .activeOnly()
        .compile(),
    );

    await tx.execute(
      sqlInsert(BrandRiskHoldTable)
        .values({
          id: p.holdId,
          brandId: p.brandId,
          caseReference: p.caseReference,
          caseCategory: p.caseCategory,
          severity: p.severity,
          holdScope: p.holdScope,
          status: 'ACTIVE_HOLD',
          title: p.title,
          merchantVisibleReason: p.merchantVisibleReason,
          internalInvestigationNotes: p.internalInvestigationNotes,
          heldAmountAtStart: p.heldAmountAtStart,
          currencyCode: p.currencyCode,
          holdStartedAt: new Date(p.holdStartedAt),
          holdExpiresAt: new Date(p.holdExpiresAt),
          placedByUserId: p.placedByUserId,
          createdBy: actorId,
          updatedBy: actorId,
        })
        .compile(),
    );

    const openCount = await this.countOpenHolds(tx, p.brandId);
    await tx.execute(
      sqlUpdate(BrandTable)
        .set({
          isPayoutHeld: true,
          activeRiskHoldCount: openCount,
          isActiveOverride:
            p.holdScope === 'FULL_BRAND_FREEZE' ? false : (brand?.isActiveOverride ?? true),
        })
        .withAuditBump(actorId)
        .whereEq(bCols.id, p.brandId)
        .compile(),
    );

    await tx.execute(
      sqlUpdate(BrandSubscriptionTable)
        .set({
          subscriptionStatus: 'FRAUD_HOLD',
        })
        .withAuditBump(actorId)
        .whereEq(BrandSubscriptionTable.cols.brandId, p.brandId)
        .whereNull(BrandSubscriptionTable.cols.deletedAt)
        .compile(),
    );

    await tx.execute(
      sqlInsert(BillingComplianceAuditLogTable)
        .values({
          brandId: p.brandId,
          riskHoldId: p.holdId,
          eventType: `RISK_HOLD_PLACED_${p.caseCategory}`,
          actorId,
          actorSource: 'PLATFORM_STAFF',
          reason: `${p.caseReference}: ${p.merchantVisibleReason}`,
        })
        .compile(),
    );
  }

  private async projectResolved(
    tx: DbExecutor,
    event: DomainEvent<BrandRiskHoldStatusUpdatedPayload>,
  ): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const hCols = BrandRiskHoldTable.cols;
    const bCols = BrandTable.cols;

    const holdRow = await tx.queryOne(
      sqlSelect(BrandRiskHoldTable)
        .select([
          hCols.caseReference,
          hCols.holdScope,
        ])
        .whereEq(hCols.id, p.holdId)
        .activeOnly()
        .compile(),
    );
    const brandRow = await tx.queryOne(
      sqlSelect(BrandTable)
        .select([
          bCols.isActiveOverride,
        ])
        .whereEq(bCols.id, p.brandId)
        .activeOnly()
        .compile(),
    );

    await tx.execute(
      sqlUpdate(BrandRiskHoldTable)
        .set({
          status: p.nextStatus,
          resolvedAt: new Date(p.resolvedAt),
          resolvedByUserId: p.resolvedByUserId,
          resolutionOutcome: p.resolutionOutcome,
        })
        .withAuditBump(actorId)
        .whereEq(hCols.id, p.holdId)
        .compile(),
    );

    const remainingHolds = await this.countOpenHolds(tx, p.brandId);
    const nextIsActiveOverride =
      p.nextStatus === 'ESCALATED_DEACTIVATED'
        ? false
        : holdRow?.holdScope === 'FULL_BRAND_FREEZE'
          ? true
          : (brandRow?.isActiveOverride ?? true);

    await tx.execute(
      sqlUpdate(BrandTable)
        .set({
          isPayoutHeld: remainingHolds > 0,
          activeRiskHoldCount: remainingHolds,
          isActiveOverride: nextIsActiveOverride,
        })
        .withAuditBump(actorId)
        .whereEq(bCols.id, p.brandId)
        .compile(),
    );

    if (remainingHolds === 0 && p.nextStatus === 'RESOLVED_CLEARED') {
      await tx.execute(
        sqlUpdate(BrandSubscriptionTable)
          .set({
            subscriptionStatus: 'ACTIVE',
          })
          .withAuditBump(actorId)
          .whereEq(BrandSubscriptionTable.cols.brandId, p.brandId)
          .whereNull(BrandSubscriptionTable.cols.deletedAt)
          .compile(),
      );
    }

    await tx.execute(
      sqlInsert(BillingComplianceAuditLogTable)
        .values({
          brandId: p.brandId,
          riskHoldId: p.holdId,
          eventType: `RISK_HOLD_${p.nextStatus}`,
          actorId,
          actorSource: 'PLATFORM_STAFF',
          reason: `${holdRow?.caseReference ?? p.holdId}: ${p.resolutionOutcome}`,
        })
        .compile(),
    );
  }

  async execute(event: DomainEvent<BrandRiskHoldLifecyclePayload>): Promise<void> {
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandRiskHoldProjectedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandRiskHoldProjectedEventHandler.CONSUMER_NAME,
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

      if (event.eventType === 'BrandRiskHoldPlaced') {
        await this.projectPlaced(tx, event as DomainEvent<BrandRiskHoldPlacedPayload>);
      } else if (event.eventType === 'BrandRiskHoldStatusUpdated') {
        await this.projectResolved(tx, event as DomainEvent<BrandRiskHoldStatusUpdatedPayload>);
      }
    });
  }
}
