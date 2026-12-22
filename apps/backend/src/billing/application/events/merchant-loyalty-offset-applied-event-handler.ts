import {
  MerchantSettlementTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { formatMoney, money, roundMoney } from '@/core/domain/money';
import { AppLogger } from '@/logger';

export interface MerchantLoyaltyOffsetAppliedPayload {
  readonly settlementId: string;
  readonly brandId: string;
  readonly offset: string;
  readonly markPaidReference?: string;
}

// Consumes MerchantLoyaltyOffsetApplied and updates MerchantSettlement netPayout and status idempotently
export class MerchantLoyaltyOffsetAppliedEventHandler
  implements EventHandler<MerchantLoyaltyOffsetAppliedPayload>
{
  public static readonly CONSUMER_NAME = 'MerchantLoyaltyOffsetAppliedEventHandler';
  private readonly log = new AppLogger('billing-loyalty-offset');
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<MerchantLoyaltyOffsetAppliedPayload>): Promise<void> {
    const p = event.payload;
    const mCols = MerchantSettlementTable.cols;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      MerchantLoyaltyOffsetAppliedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: MerchantLoyaltyOffsetAppliedEventHandler.CONSUMER_NAME,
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

      const row = await tx.queryOne(
        sqlSelect(MerchantSettlementTable)
          .select([
            mCols.id,
            mCols.grossOnlinePayable,
            mCols.cashCommissionReceivable,
          ])
          .whereEq(mCols.id, p.settlementId)
          .activeOnly()
          .compile(),
      );
      if (!row) return;

      const offset = roundMoney(p.offset);
      const nextPayout = roundMoney(
        money(row.grossOnlinePayable).minus(money(row.cashCommissionReceivable)).plus(offset),
      );
      await tx.execute(
        sqlUpdate(MerchantSettlementTable)
          .set({
            loyaltyFeeOffset: formatMoney(offset),
            netPayout: formatMoney(nextPayout),
            status: p.markPaidReference ? 'PAID' : 'PENDING_PAYOUT',
            payoutReference: p.markPaidReference ?? undefined,
            paidAt: p.markPaidReference ? new Date() : undefined,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(mCols.id, p.settlementId)
          .compile(),
      );
      this.log.info`Applied ${formatMoney(offset)} loyalty offset to settlement ${p.settlementId}`;
    });
  }
}
