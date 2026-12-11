import * as crypto from 'node:crypto';
import { type DbExecutor, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { EventBus } from '@/core/application/event-bus';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';
import type { NotificationPort } from '@/orders/application/notification-port';
import type {
  OrderSettledEvent,
  OrderSettlementFinancialsRequestedPayload,
  OrderTransitionedEvent,
} from '@/orders/domain/order-events';

interface OrderSettlementSagaState extends Record<string, unknown> {
  orderId: string;
  branchId: string;
  brandId: string;
  billingRequested: boolean;
}

function consumerScopedEventId(eventId: string, consumerName: string): string {
  const hex = crypto.createHash('sha256').update(`${eventId}:${consumerName}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Coordinates post-settlement double-entry billing requests (`OrderSettlementFinancialsRequested`)
 * and customer push notifications (`OrderTransitioned`), deduplicating events atomically.
 */
export class OrderSettlementSaga {
  private static readonly SAGA_TYPE = 'OrderBillingSettlementSaga';
  private static readonly CONSUMER_NAME = 'OrderSettlementSaga';
  private readonly log = new AppLogger('order-saga');
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly sagaRepo: PgSagaRepository;
  private readonly notifier: NotificationPort;

  constructor(
    uow: UnitOfWork,
    eventBus: EventBus,
    sagaRepo: PgSagaRepository,
    notifier: NotificationPort,
  ) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.sagaRepo = sagaRepo;
    this.notifier = notifier;
  }

  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const scopedId = consumerScopedEventId(eventId, OrderSettlementSaga.CONSUMER_NAME);
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId: scopedId,
        consumerName: OrderSettlementSaga.CONSUMER_NAME,
      })
      .onConflictDoNothing([
        pCols.eventId,
      ])
      .returning([
        pCols.eventId,
      ])
      .compile();

    const row = await tx.queryOne(ins);
    return Boolean(row);
  }

  public register(eventBus: EventBus): void {
    eventBus.subscribe('OrderSettled', async (event) => {
      await this.onOrderSettled(event as unknown as OrderSettledEvent);
    });

    eventBus.subscribe('OrderTransitioned', async (event) => {
      await this.onOrderTransitioned(event as unknown as OrderTransitionedEvent);
    });
  }

  private async onOrderSettled(event: OrderSettledEvent): Promise<void> {
    const actorId = event.metadata.actorId;
    const claimedSaga = await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) {
        return null;
      }

      const saga = await this.sagaRepo.findOrCreate<OrderSettlementSagaState>(
        OrderSettlementSaga.SAGA_TYPE,
        event.payload.orderId,
        'REQUEST_DOUBLE_ENTRY_BILLING',
        {
          orderId: event.payload.orderId,
          branchId: event.payload.branchId,
          brandId: event.payload.brandId,
          billingRequested: false,
        },
        actorId,
        tx,
      );

      if (saga.status === 'COMPLETED' || saga.statePayload.billingRequested) {
        return null;
      }

      const advanced = await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPLETED',
        'COMPLETED',
        {
          ...saga.statePayload,
          billingRequested: true,
        },
        actorId,
        null,
        tx,
      );
      return advanced ? saga : null;
    });

    if (!claimedSaga) return;

    try {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: event.payload.orderId,
          aggregateType: 'OrderSettlementSaga',
          eventType: 'OrderSettlementFinancialsRequested',
          version: 1,
          occurredAt: new Date(),
          payload: {
            orderId: event.payload.orderId,
            branchId: event.payload.branchId,
            brandId: event.payload.brandId,
            currencyCode: event.payload.currencyCode,
            customerId: event.payload.customerId,
            paymentMethod: event.payload.paymentMethod,
            gatewayReference: event.payload.gatewayReference,
            subtotal: event.payload.subtotal,
            vat: event.payload.vatTotal,
            deliveryFee: event.payload.deliveryFee,
            loyaltyDiscount: event.payload.loyaltyDiscount,
            allowLoyaltyEarn: event.payload.allowLoyaltyEarn,
          } satisfies OrderSettlementFinancialsRequestedPayload,
          metadata: event.metadata,
        },
      ]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown billing saga error';
      await this.uow.transaction((tx) =>
        this.sagaRepo.advanceStep(
          claimedSaga.id,
          claimedSaga.rowVersion + 1,
          'BILLING_REQUEST_FAILED',
          'FAILED',
          claimedSaga.statePayload,
          actorId,
          message,
          tx,
        ),
      );
      this.log.error`OrderBillingSettlementSaga failed for ${event.payload.orderId}: ${message}`;
      throw error;
    }
  }

  private async onOrderTransitioned(event: OrderTransitionedEvent): Promise<void> {
    if (!event.payload.customerId) return;

    const claimed = await this.uow.transaction((tx) => this.claimEventOnce(event.eventId, tx));
    if (!claimed) return;

    await this.notifier.notifyCustomerOrderStatus({
      userId: event.payload.customerId,
      orderId: event.payload.orderId,
      branchId: event.payload.branchId,
      status: event.payload.toStatus,
      title: `Order ${event.payload.toStatus.replaceAll('_', ' ')}`,
      body: `Your order status is now ${event.payload.toStatus}.`,
      deepLink: `foodapp://orders/${event.payload.orderId}`,
      occurredAt: event.occurredAt.toISOString(),
    });
  }
}
