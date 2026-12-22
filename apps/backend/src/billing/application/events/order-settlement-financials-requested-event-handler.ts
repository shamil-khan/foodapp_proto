import { ProcessedEventTable, sqlDelete, sqlInsert, type UnitOfWork } from '@foodapp/db';
import Decimal from 'decimal.js';
import type { RecordOrderFinancialsCommandHandler } from '@/billing/application/settlement/record-order-financials-command-handler';
import type { PaymentChannelMode } from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { AppLogger } from '@/logger';

export interface OrderSettlementFinancialsRequestedPayload {
  readonly orderId: string;
  readonly branchId: string;
  readonly brandId: string;
  readonly customerId?: string;
  readonly paymentMethod: PaymentChannelMode;
  readonly gatewayReference?: string;
  readonly subtotal: string;
  readonly vat: string;
  readonly deliveryFee: string;
  readonly loyaltyDiscount: string;
  readonly allowLoyaltyEarn: boolean;
}

// Thin event subscriber claiming ProcessedEvent and invoking RecordOrderFinancialsCommandHandler directly
export class OrderSettlementFinancialsRequestedEventHandler
  implements EventHandler<OrderSettlementFinancialsRequestedPayload>
{
  public static readonly CONSUMER_NAME = 'OrderSettlementFinancialsRequestedEventHandler';
  private readonly log = new AppLogger('billing-order-financials');
  private readonly uow: UnitOfWork;
  private readonly recordFinancialsHandler: RecordOrderFinancialsCommandHandler;

  constructor(uow: UnitOfWork, recordFinancialsHandler: RecordOrderFinancialsCommandHandler) {
    this.uow = uow;
    this.recordFinancialsHandler = recordFinancialsHandler;
  }

  async execute(event: DomainEvent<OrderSettlementFinancialsRequestedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      OrderSettlementFinancialsRequestedEventHandler.CONSUMER_NAME,
    );

    const claimed = await this.uow.queryOne(
      sqlInsert(ProcessedEventTable)
        .values({
          eventId: claimId,
          consumerName: OrderSettlementFinancialsRequestedEventHandler.CONSUMER_NAME,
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

    try {
      const res = await this.recordFinancialsHandler.execute({
        orderId: p.orderId,
        branchId: p.branchId,
        brandId: p.brandId,
        customerId: p.customerId,
        paymentMethod: p.paymentMethod,
        gatewayReference: p.gatewayReference,
        subtotal: new Decimal(p.subtotal),
        vat: new Decimal(p.vat),
        deliveryFee: new Decimal(p.deliveryFee),
        loyaltyDiscount: new Decimal(p.loyaltyDiscount),
        allowLoyaltyEarn: p.allowLoyaltyEarn,
        actorId: event.metadata.actorId,
        requestId: event.metadata.requestId,
      });
      if (!res.ok) {
        throw res.error;
      }
      this.log.info`Recorded double-entry financials for order ${p.orderId}`;
    } catch (error) {
      await this.uow
        .execute(sqlDelete(ProcessedEventTable).whereEq(pCols.eventId, claimId).compile())
        .catch((cleanupErr) => {
          this.log.error`Failed to release ProcessedEvent claim ${claimId}: ${cleanupErr}`;
        });
      throw error;
    }
  }
}
