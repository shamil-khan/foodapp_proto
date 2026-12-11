import {
  type MenuPricingPolicyMode,
  PricingPolicyTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { PricingPolicyAggregate } from '@/catalog/domain/pricing-policy-aggregate';
import {
  DEFAULT_PRICING_POLICY,
  type PricingPolicyConfig,
} from '@/catalog/domain/pricing-workflow';
import type { EventBus } from '@/core/application/event-bus';

/**
 * Persistence adapter for brand-level and branch-level `PricingPolicyAggregate` records,
 * publishing `BrandMenuUpdated` or `BranchMenuUpdated` events strictly post-commit.
 */
export class PricingPolicyRepository {
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async getEffectivePolicy(brandId: string, branchId: string | null): Promise<PricingPolicyConfig> {
    const pCols = PricingPolicyTable.cols;
    const rows = await this.uow.queryMany(
      sqlSelect(PricingPolicyTable)
        .select([
          pCols.branchId,
          pCols.menuPricingMode,
          pCols.maxDirectPriceDeltaPercent,
          pCols.allowBranchLocalItems,
          pCols.maxDirectOrderDiscountPercent,
          pCols.allowFullCompWaiveOff,
          pCols.requireReasonForCompOrDiscount,
          pCols.maxDirectRefundAmount,
        ])
        .whereEq(pCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );

    const chosen =
      (branchId ? rows.find((r) => r.branchId === branchId) : undefined) ??
      rows.find((r) => r.branchId === null);

    if (!chosen) {
      return DEFAULT_PRICING_POLICY;
    }

    return {
      menuPricingMode: chosen.menuPricingMode as MenuPricingPolicyMode,
      maxDirectPriceDeltaPercent: Number.parseFloat(chosen.maxDirectPriceDeltaPercent),
      allowBranchLocalItems: chosen.allowBranchLocalItems,
      maxDirectOrderDiscountPercent: Number.parseFloat(chosen.maxDirectOrderDiscountPercent),
      allowFullCompWaiveOff: chosen.allowFullCompWaiveOff,
      requireReasonForCompOrDiscount: chosen.requireReasonForCompOrDiscount,
      maxDirectRefundAmount: Number.parseFloat(chosen.maxDirectRefundAmount),
    };
  }

  async findPolicyId(brandId: string, branchId: string | null): Promise<string | null> {
    const pCols = PricingPolicyTable.cols;
    const rows = await this.uow.queryMany(
      sqlSelect(PricingPolicyTable)
        .select([
          pCols.id,
          pCols.branchId,
        ])
        .whereEq(pCols.brandId, brandId)
        .activeOnly()
        .compile(),
    );
    return rows.find((r) => r.branchId === branchId)?.id ?? null;
  }

  async saveAggregate(params: {
    readonly aggregate: PricingPolicyAggregate;
    readonly isNew: boolean;
    readonly actorId: string;
  }): Promise<void> {
    const snap = params.aggregate.snapshot;
    const events = params.aggregate.pullDomainEvents();
    const pCols = PricingPolicyTable.cols;

    await this.uow.transaction(async (tx) => {
      if (params.isNew) {
        await tx.execute(
          sqlInsert(PricingPolicyTable)
            .values({
              id: snap.id,
              brandId: snap.brandId,
              branchId: snap.branchId,
              menuPricingMode: snap.menuPricingMode,
              maxDirectPriceDeltaPercent: snap.maxDirectPriceDeltaPercent.toFixed(2),
              allowBranchLocalItems: snap.allowBranchLocalItems,
              maxDirectOrderDiscountPercent: snap.maxDirectOrderDiscountPercent.toFixed(2),
              allowFullCompWaiveOff: snap.allowFullCompWaiveOff,
              requireReasonForCompOrDiscount: snap.requireReasonForCompOrDiscount,
              maxDirectRefundAmount: snap.maxDirectRefundAmount.toFixed(2),
              createdBy: params.actorId,
              updatedBy: params.actorId,
            })
            .compile(),
        );
        return;
      }

      await tx.execute(
        sqlUpdate(PricingPolicyTable)
          .set({
            menuPricingMode: snap.menuPricingMode,
            maxDirectPriceDeltaPercent: snap.maxDirectPriceDeltaPercent.toFixed(2),
            allowBranchLocalItems: snap.allowBranchLocalItems,
            maxDirectOrderDiscountPercent: snap.maxDirectOrderDiscountPercent.toFixed(2),
            allowFullCompWaiveOff: snap.allowFullCompWaiveOff,
            requireReasonForCompOrDiscount: snap.requireReasonForCompOrDiscount,
            maxDirectRefundAmount: snap.maxDirectRefundAmount.toFixed(2),
          })
          .withAuditBump(params.actorId)
          .whereEq(pCols.id, snap.id)
          .whereNull(pCols.deletedAt)
          .compile(),
      );
    });

    if (events.length > 0) {
      await this.eventBus.publish(events);
    }
  }
}
