import * as crypto from 'node:crypto';
import { type DbExecutor, ProcessedEventTable, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { EventBus } from '@/core/application/event-bus';
import { consumerScopedEventId } from '@/core/domain/domain-event';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type {
  LoyaltyHoldConfirmedEvent,
  LoyaltyHoldFailedEvent,
  LoyaltyHoldRequestedPayload,
  OrderPlacedEvent,
} from '@/orders/domain/order-events';

interface OrderCheckoutSagaState extends Record<string, unknown> {
  orderId: string;
  userId?: string;
  pointsRequested: number;
  loyaltyStatus: 'SKIPPED' | 'REQUESTED' | 'CONFIRMED' | 'FAILED';
}

// Coordinates storefront checkout loyalty holds and compensating order cancellation via Rehydrator + Committer
export class OrderCheckoutSaga {
  private static readonly SAGA_TYPE = 'OrderCheckoutCoordinationSaga';
  public static readonly CONSUMER_NAME = 'OrderCheckoutSaga';
  private readonly log = new AppLogger('order-checkout-saga');
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly sagaRepo: PgSagaRepository;
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;

  constructor(
    uow: UnitOfWork,
    eventBus: EventBus,
    sagaRepo: PgSagaRepository,
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
  ) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.sagaRepo = sagaRepo;
    this.rehydrator = rehydrator;
    this.committer = committer;
  }

  // Claims a consumer-scoped event ID inside the active transaction for at-most-once delivery
  private async claimEventOnce(eventId: string, tx: DbExecutor): Promise<boolean> {
    const pCols = ProcessedEventTable.cols;
    const scopedId = consumerScopedEventId(eventId, OrderCheckoutSaga.CONSUMER_NAME);
    const ins = sqlInsert(ProcessedEventTable)
      .values({
        eventId: scopedId,
        consumerName: OrderCheckoutSaga.CONSUMER_NAME,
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

  async onOrderPlaced(event: OrderPlacedEvent): Promise<void> {
    if (event.payload.loyaltyPointsHeld <= 0 || !event.payload.customerId) return;

    const actorId = event.metadata.actorId;
    const shouldPublish = await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return false;

      const saga = await this.sagaRepo.findOrCreate<OrderCheckoutSagaState>(
        OrderCheckoutSaga.SAGA_TYPE,
        event.payload.orderId,
        'REQUEST_LOYALTY_HOLD',
        {
          orderId: event.payload.orderId,
          userId: event.payload.customerId,
          pointsRequested: event.payload.loyaltyPointsHeld,
          loyaltyStatus: 'REQUESTED',
        },
        actorId,
        tx,
      );

      return saga.status === 'RUNNING';
    });

    if (!shouldPublish) return;

    // Publish LoyaltyHoldRequested strictly post-commit
    await this.eventBus.publish([
      {
        eventId: crypto.randomUUID(),
        aggregateId: event.payload.orderId,
        aggregateType: 'OrderCheckoutSaga',
        eventType: 'LoyaltyHoldRequested',
        version: 1,
        occurredAt: new Date(),
        payload: {
          orderId: event.payload.orderId,
          userId: event.payload.customerId,
          brandId: event.payload.brandId,
          issuerScope: event.payload.loyaltyWalletScope ?? 'PLATFORM',
          pointsToHold: event.payload.loyaltyPointsHeld,
          allowLoyaltyRedeem: event.payload.allowLoyaltyRedeem,
        } satisfies LoyaltyHoldRequestedPayload,
        metadata: event.metadata,
      },
    ]);
  }

  async onLoyaltyHoldConfirmed(event: LoyaltyHoldConfirmedEvent): Promise<void> {
    await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return;

      const saga = await this.sagaRepo.findOrCreate<OrderCheckoutSagaState>(
        OrderCheckoutSaga.SAGA_TYPE,
        event.payload.orderId,
        'LOYALTY_CONFIRMED',
        {
          orderId: event.payload.orderId,
          pointsRequested: 0,
          loyaltyStatus: 'CONFIRMED',
        },
        event.metadata.actorId,
        tx,
      );
      if (saga.status === 'COMPLETED') return;

      const nextState: OrderCheckoutSagaState = {
        orderId: saga.statePayload.orderId,
        userId: saga.statePayload.userId,
        pointsRequested: saga.statePayload.pointsRequested,
        loyaltyStatus: 'CONFIRMED',
      };
      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPLETED',
        'COMPLETED',
        nextState,
        event.metadata.actorId,
        null,
        tx,
      );
    });
  }

  async onLoyaltyHoldFailed(event: LoyaltyHoldFailedEvent): Promise<void> {
    const { orderId, reason } = event.payload;

    const shouldCompensate = await this.uow.transaction(async (tx) => {
      if (!(await this.claimEventOnce(event.eventId, tx))) return false;

      const saga = await this.sagaRepo.findOrCreate<OrderCheckoutSagaState>(
        OrderCheckoutSaga.SAGA_TYPE,
        orderId,
        'LOYALTY_FAILED',
        {
          orderId,
          pointsRequested: 0,
          loyaltyStatus: 'FAILED',
        },
        event.metadata.actorId,
        tx,
      );
      if (saga.status === 'COMPLETED' || saga.status === 'FAILED') {
        return false;
      }

      const nextState: OrderCheckoutSagaState = {
        orderId: saga.statePayload.orderId,
        userId: saga.statePayload.userId,
        pointsRequested: saga.statePayload.pointsRequested,
        loyaltyStatus: 'FAILED',
      };
      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPENSATED',
        'FAILED',
        nextState,
        event.metadata.actorId,
        reason,
        tx,
      );
      return true;
    });

    if (!shouldCompensate) return;

    // Rehydrate OrderAggregate and commit compensating cancellation
    const order = await this.rehydrator.rehydrate(orderId, OrderAggregate.empty);
    if (order && order.snapshot.status !== 'CANCELLED' && order.snapshot.status !== 'REJECTED') {
      const cancelRes = order.cancelOrReject(
        'CANCELLED',
        `Loyalty hold failed: ${reason}`,
        event.metadata,
      );
      if (cancelRes.ok) {
        await this.committer.commit(order);
      }
    }

    this.log.error`Compensated order ${orderId} after LoyaltyHoldFailed: ${reason}`;
  }
}
