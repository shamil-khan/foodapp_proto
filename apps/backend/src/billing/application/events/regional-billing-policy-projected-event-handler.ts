import {
  BillingDiscountPolicyTable,
  BillingPlanPolicyTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  RegionalBillingPlanUpsertedPayload,
  RegionalDiscountPolicyUpsertedPayload,
} from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { BillingPricingModel } from '@/core/domain/shared-types';

type RegionalBillingPolicyEventPayload =
  | RegionalBillingPlanUpsertedPayload
  | RegionalDiscountPolicyUpsertedPayload;

// Idempotent read-model projector syncing BillingPlanPolicyTable & BillingDiscountPolicyTable
export class RegionalBillingPolicyProjectedEventHandler
  implements EventHandler<RegionalBillingPolicyEventPayload>
{
  public static readonly CONSUMER_NAME = 'RegionalBillingPolicyProjectedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<RegionalBillingPolicyEventPayload>): Promise<void> {
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      RegionalBillingPolicyProjectedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: RegionalBillingPolicyProjectedEventHandler.CONSUMER_NAME,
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

      if (event.eventType === 'RegionalBillingPlanUpserted') {
        const p = event.payload as RegionalBillingPlanUpsertedPayload;
        const planCols = BillingPlanPolicyTable.cols;
        if (!p.isNew) {
          await tx.execute(
            sqlUpdate(BillingPlanPolicyTable)
              .set({
                name: p.name,
                description: p.description,
                pricingModel: p.pricingModel as BillingPricingModel,
                monthlyBaseFee: p.monthlyBaseFee,
                commissionRatePercent: p.commissionRatePercent,
                freeTurnoverShieldAmount: p.freeTurnoverShieldAmount,
                includedModuleKeys: p.includedModuleKeysCsv,
                sortOrder: p.sortOrder,
              })
              .withAuditBump(actorId)
              .whereEq(planCols.id, p.planId)
              .whereNull(planCols.deletedAt)
              .compile(),
          );
          return;
        }
        await tx.execute(
          sqlInsert(BillingPlanPolicyTable)
            .values({
              id: p.planId,
              countryCode: p.countryCode,
              currencyCode: p.currencyCode,
              brandType: p.brandType,
              planCode: p.planCode,
              name: p.name,
              description: p.description,
              pricingModel: p.pricingModel as BillingPricingModel,
              monthlyBaseFee: p.monthlyBaseFee,
              commissionRatePercent: p.commissionRatePercent,
              freeTurnoverShieldAmount: p.freeTurnoverShieldAmount,
              includedModuleKeys: p.includedModuleKeysCsv,
              sortOrder: p.sortOrder,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
        return;
      }

      if (event.eventType === 'RegionalDiscountPolicyUpserted') {
        const p = event.payload as RegionalDiscountPolicyUpsertedPayload;
        const dCols = BillingDiscountPolicyTable.cols;
        if (!p.isNew) {
          await tx.execute(
            sqlUpdate(BillingDiscountPolicyTable)
              .set({
                name: p.name,
                halfYearlyDiscountPercent: p.halfYearlyDiscountPercent,
                yearlyDiscountPercent: p.yearlyDiscountPercent,
                launchPromoPercent: p.launchPromoPercent,
                launchPromoMonths: p.launchPromoMonths,
                referralBonusPercent: p.referralBonusPercent,
              })
              .withAuditBump(actorId)
              .whereEq(dCols.id, p.discountPolicyId)
              .whereNull(dCols.deletedAt)
              .compile(),
          );
          return;
        }
        await tx.execute(
          sqlInsert(BillingDiscountPolicyTable)
            .values({
              id: p.discountPolicyId,
              countryCode: p.countryCode,
              currencyCode: p.currencyCode,
              name: p.name,
              halfYearlyDiscountPercent: p.halfYearlyDiscountPercent,
              yearlyDiscountPercent: p.yearlyDiscountPercent,
              launchPromoPercent: p.launchPromoPercent,
              launchPromoMonths: p.launchPromoMonths,
              referralBonusPercent: p.referralBonusPercent,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );
      }
    });
  }
}
