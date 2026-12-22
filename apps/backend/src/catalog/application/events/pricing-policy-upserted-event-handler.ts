import {
  PricingPolicyTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { PricingPolicyUpsertedPayload } from '@/catalog/domain/catalog-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting PricingPolicyUpserted onto PricingPolicyTable
export class PricingPolicyUpsertedEventHandler
  implements EventHandler<PricingPolicyUpsertedPayload>
{
  public static readonly CONSUMER_NAME = 'PricingPolicyUpsertedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<PricingPolicyUpsertedPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const ppCols = PricingPolicyTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      PricingPolicyUpsertedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: PricingPolicyUpsertedEventHandler.CONSUMER_NAME,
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

      if (p.isNew) {
        await tx.execute(
          sqlInsert(PricingPolicyTable)
            .values({
              id: p.policyId,
              brandId: p.brandId,
              branchId: p.branchId,
              menuPricingMode: p.menuPricingMode,
              maxDirectPriceDeltaPercent: p.maxDirectPriceDeltaPercent.toFixed(2),
              allowBranchLocalItems: p.allowBranchLocalItems,
              maxDirectOrderDiscountPercent: p.maxDirectOrderDiscountPercent.toFixed(2),
              allowFullCompWaiveOff: p.allowFullCompWaiveOff,
              requireReasonForCompOrDiscount: p.requireReasonForCompOrDiscount,
              maxDirectRefundAmount: p.maxDirectRefundAmount.toFixed(2),
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
        return;
      }

      await tx.execute(
        sqlUpdate(PricingPolicyTable)
          .set({
            menuPricingMode: p.menuPricingMode,
            maxDirectPriceDeltaPercent: p.maxDirectPriceDeltaPercent.toFixed(2),
            allowBranchLocalItems: p.allowBranchLocalItems,
            maxDirectOrderDiscountPercent: p.maxDirectOrderDiscountPercent.toFixed(2),
            allowFullCompWaiveOff: p.allowFullCompWaiveOff,
            requireReasonForCompOrDiscount: p.requireReasonForCompOrDiscount,
            maxDirectRefundAmount: p.maxDirectRefundAmount.toFixed(2),
          })
          .withAuditBump(actorId)
          .whereEq(ppCols.id, p.policyId)
          .whereNull(ppCols.deletedAt)
          .compile(),
      );
    });
  }
}
