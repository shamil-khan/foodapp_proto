import * as crypto from 'node:crypto';
import { type DbExecutor, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { EventBus } from '@/core/application/event-bus';
import { consumerScopedEventId } from '@/core/domain/domain-event';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';
import type {
  OrderSettledEvent,
  OrderSettlementFinancialsRequestedPayload,
} from '@/orders/domain/order-events';

interface OrderSettlementSagaState extends Record<string, unknown> {
  orderId: string;
  branchId: string;
  brandId: string;
  billingRequested: boolean;
}

// Coordinates post-settlement double-entry billing requests (OrderSettled -> OrderSettlementFinancialsRequested)
export class OrderSettlementSaga {
  private static readonly SAGA_TYPE = 'OrderBillingSettlementSaga';
  public static readonly CONSUMER_NAME = 'OrderSettlementSaga';
  private readonly log = new AppLogger('order-saga');
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly sagaRepo: PgSagaRepository;

  constructor(uow: UnitOfWork, eventBus: EventBus, sagaRepo: PgSagaRepository) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.sagaRepo = sagaRepo;
  }

  // Claims a consumer-scoped event ID inside the active transaction for at-most-once delivery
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

  async onOrderSettled(event: OrderSettledEvent): Promise<void> {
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

      const nextState: OrderSettlementSagaState = {
        orderId: saga.statePayload.orderId,
        branchId: saga.statePayload.branchId,
        brandId: saga.statePayload.brandId,
        billingRequested: true,
      };
      const advanced = await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPLETED',
        'COMPLETED',
        nextState,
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
}
