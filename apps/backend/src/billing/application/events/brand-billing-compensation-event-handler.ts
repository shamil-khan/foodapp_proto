import {
  BrandSubscriptionAddonTable,
  BrandSubscriptionTable,
  sqlDelete,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';

// Compensating rollback handler deleting BrandSubscription & Addon rows when a parallel onboarding step fails
export class BrandBillingCompensationEventHandler
  implements
    EventHandler<{
      readonly brandId: string;
    }>
{
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(
    event: DomainEvent<{
      readonly brandId: string;
    }>,
  ): Promise<void> {
    const { brandId } = event.payload;
    const sCols = BrandSubscriptionTable.cols;
    await this.uow.transaction(async (tx) => {
      const sub = await tx.queryOne(
        sqlSelect(BrandSubscriptionTable)
          .select([
            sCols.id,
          ])
          .whereEq(sCols.brandId, brandId)
          .compile(),
      );
      if (sub) {
        await tx.execute(
          sqlDelete(BrandSubscriptionAddonTable)
            .whereEq(BrandSubscriptionAddonTable.cols.subscriptionId, sub.id)
            .compile(),
        );
      }
      await tx.execute(sqlDelete(BrandSubscriptionTable).whereEq(sCols.brandId, brandId).compile());
    });
  }
}
