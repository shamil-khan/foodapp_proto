import * as crypto from 'node:crypto';
import {
  CUSTOMER_PERMISSIONS,
  type DbExecutor,
  ProcessedEventTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventBus } from '@/core/application/event-bus';
import type { ScopedFactory } from '@/core/application/scoped-factory';
import type { PgSagaRepository } from '@/core/infrastructure/pg-saga-repository';
import { AppLogger } from '@/logger';
import type {
  LoyaltyHoldConfirmedEvent,
  LoyaltyHoldFailedEvent,
  LoyaltyHoldRequestedPayload,
  OrderPlacedEvent,
} from '@/orders/domain/order-events';
import type { OrderRepository } from '@/orders/infrastructure/order-repository';

interface OrderCheckoutSagaState extends Record<string, unknown> {
  orderId: string;
  userId?: string;
  pointsRequested: number;
  loyaltyStatus: 'SKIPPED' | 'REQUESTED' | 'CONFIRMED' | 'FAILED';
}

function consumerScopedEventId(eventId: string, consumerName: string): string {
  const hex = crypto.createHash('sha256').update(`${eventId}:${consumerName}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Singleton process manager coordinating storefront checkout loyalty point holds
 * and compensating order cancellation via a short-lived OrderRepository scope.
 * Uses atomic `ProcessedEventTable` claims inside transactions for idempotent delivery.
 */
export class OrderCheckoutSaga {
  private static readonly SAGA_TYPE = 'OrderCheckoutCoordinationSaga';
  private static readonly CONSUMER_NAME = 'OrderCheckoutSaga';
  private readonly log = new AppLogger('order-checkout-saga');
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly sagaRepo: PgSagaRepository;
  private readonly orderRepoFactory: ScopedFactory<OrderRepository>;

  constructor(
    uow: UnitOfWork,
    eventBus: EventBus,
    sagaRepo: PgSagaRepository,
    orderRepoFactory: ScopedFactory<OrderRepository>,
  ) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.sagaRepo = sagaRepo;
    this.orderRepoFactory = orderRepoFactory;
  }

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

  public register(eventBus: EventBus): void {
    eventBus.subscribe('OrderPlaced', async (rawEvent) => {
      await this.onOrderPlaced(rawEvent as OrderPlacedEvent);
    });

    eventBus.subscribe('LoyaltyHoldConfirmed', async (rawEvent) => {
      const event = rawEvent as LoyaltyHoldConfirmedEvent;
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
        await this.sagaRepo.advanceStep(
          saga.id,
          saga.rowVersion,
          'COMPLETED',
          'COMPLETED',
          {
            ...saga.statePayload,
            loyaltyStatus: 'CONFIRMED',
          },
          event.metadata.actorId,
          null,
          tx,
        );
      });
    });

    eventBus.subscribe('LoyaltyHoldFailed', async (rawEvent) => {
      await this.onLoyaltyHoldFailed(rawEvent as LoyaltyHoldFailedEvent);
    });
  }

  private async onLoyaltyHoldFailed(event: LoyaltyHoldFailedEvent): Promise<void> {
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

      await this.sagaRepo.advanceStep(
        saga.id,
        saga.rowVersion,
        'COMPENSATED',
        'FAILED',
        {
          ...saga.statePayload,
          loyaltyStatus: 'FAILED',
        },
        event.metadata.actorId,
        reason,
        tx,
      );
      return true;
    });

    if (!shouldCompensate) return;

    const scoped = this.orderRepoFactory({
      requestId: event.metadata.requestId ?? `saga-checkout-${Date.now()}`,
      actorId: event.metadata.actorId,
      actorSource: 'CUSTOMER',
      brandId: event.metadata.brandId,
      permissions: CUSTOMER_PERMISSIONS,
    });

    try {
      const order = await scoped.service.findById(orderId, {
        bypassTenantScope: true,
      });
      if (order && order.snapshot.status !== 'CANCELLED' && order.snapshot.status !== 'REJECTED') {
        const cancelRes = order.cancelOrReject(
          'CANCELLED',
          `Loyalty hold failed: ${reason}`,
          event.metadata,
        );
        if (cancelRes.ok) {
          await scoped.service.save(order);
        }
      }
    } finally {
      await scoped.dispose();
    }

    this.log.error`Compensated order ${orderId} after LoyaltyHoldFailed: ${reason}`;
  }

  private async onOrderPlaced(event: OrderPlacedEvent): Promise<void> {
    if (event.payload.loyaltyPointsHeld <= 0 || !event.payload.customerId) return;

    const actorId = event.metadata.actorId;
    // Persist RUNNING Saga state inside UnitOfWork before publishing LoyaltyHoldRequested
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
}
