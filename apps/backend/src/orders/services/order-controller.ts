import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import { DomainError, type Result } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { CartLineInput, CartStorePort } from '@/orders/application/cart-service';
import type { OfflinePosOrderBatchItem } from '@/orders/application/pos-sync-command';
import type {
  CustomerOrderSummaryDto,
  OrderDetailDto,
  OrderStreamEventDto,
  PosOrderSummaryDto,
} from '@/orders/application/queries';
import type {
  OrderChannel,
  OrderLoyaltyScope,
  OrderPaymentMode,
  OrderStatus,
} from '@/orders/domain/order-events';
import type { KdsTicketOutput } from '@/orders/domain/order-visitor';

export class OrderController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly cartStore: CartStorePort;
  private readonly eventBus: EventBus;
  private readonly request: RequestContext;

  constructor(
    commandBus: CommandBus,
    queryBus: QueryBus,
    cartStore: CartStorePort,
    eventBus: EventBus,
    request: RequestContext,
  ) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.cartStore = cartStore;
    this.eventBus = eventBus;
    this.request = request;
  }

  async getCart(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
  ) {
    if (this.request.actorSource === 'ANONYMOUS') {
      return c.json(
        {
          code: 'UNAUTHORIZED',
          error: 'Customer session required',
        },
        401,
      );
    }
    if (this.request.actorSource !== 'CUSTOMER') {
      return c.json(
        {
          code: 'FORBIDDEN',
          error: 'Business staff accounts cannot manage customer carts',
        },
        403,
      );
    }
    const cart = await this.cartStore.getCart(this.request.actorId, params.branchId);
    return c.json(
      (cart ?? {
        userId: this.request.actorId,
        branchId: params.branchId,
        orderSource: 'ONLINE_DELIVERY',
        lines: [],
        updatedAt: new Date().toISOString(),
      }) as unknown as Record<string, unknown>,
      200,
    );
  }

  async upsertCart(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
    body: {
      orderSource: OrderChannel;
      promoCode?: string;
      mergeWithExisting?: boolean;
      lines: CartLineInput[];
    },
  ) {
    if (this.request.actorSource === 'ANONYMOUS') {
      return c.json(
        {
          code: 'UNAUTHORIZED',
          error: 'Customer session required',
        },
        401,
      );
    }
    if (this.request.actorSource !== 'CUSTOMER') {
      return c.json(
        {
          code: 'FORBIDDEN',
          error: 'Business staff accounts cannot manage customer carts',
        },
        403,
      );
    }

    if (body.mergeWithExisting) {
      const merged = await this.cartStore.mergeGuestCart({
        userId: this.request.actorId,
        branchId: params.branchId,
        orderSource: body.orderSource,
        promoCode: body.promoCode,
        guestLines: body.lines,
      });
      return c.json(merged as unknown as Record<string, unknown>, 200);
    }
    const cart = {
      userId: this.request.actorId,
      branchId: params.branchId,
      orderSource: body.orderSource,
      promoCode: body.promoCode,
      lines: body.lines,
      updatedAt: new Date().toISOString(),
    };
    await this.cartStore.saveCart(cart);
    return c.json(cart as unknown as Record<string, unknown>, 200);
  }

  async previewOrder(
    c: Context<AppEnv>,
    body: {
      branchId: string;
      orderSource: OrderChannel;
      promoCode?: string;
      items: CartLineInput[];
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          branchId: string;
          currencyCode: string;
          subtotal: string;
          vatTotal: string;
          deliveryFee: string;
          promoDiscount: string;
          totalAmount: string;
          allowLoyaltyEarn: boolean;
          allowLoyaltyRedeem: boolean;
        },
        DomainError
      >
    >('PreviewOrder', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async checkoutOrder(
    c: Context<AppEnv>,
    body: {
      branchId: string;
      orderSource: OrderChannel;
      paymentMethod: OrderPaymentMode;
      paymentToken?: string;
      promoCode?: string;
      loyaltyPointsToRedeem?: number;
      loyaltyWalletScope?: OrderLoyaltyScope;
      items?: CartLineInput[];
    },
  ) {
    const idempotencyKey = c.req.header('Idempotency-Key')?.trim();
    const res = await this.commandBus.dispatch<
      Result<
        {
          orderId: string;
          currencyCode: string;
          status: OrderStatus;
          totalAmount: string;
          gatewayReference?: string;
        },
        DomainError
      >
    >('CheckoutOrder', {
      ...body,
      idempotencyKey,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async listMyOrders(c: Context<AppEnv>) {
    if (this.request.actorSource !== 'CUSTOMER') {
      return c.json(
        {
          code: 'FORBIDDEN',
          error: 'Customer session required',
        },
        403,
      );
    }
    const orders = await this.queryBus.ask<CustomerOrderSummaryDto[]>('ListCustomerOrders', {
      customerId: this.request.actorId,
    });
    return c.json(
      {
        orders,
      },
      200,
    );
  }

  async getOrderDetail(
    c: Context<AppEnv>,
    params: {
      id: string;
    },
  ) {
    try {
      const detail = await this.queryBus.ask<OrderDetailDto | null>('GetOrderById', {
        orderId: params.id,
      });
      if (!detail) {
        return c.json(
          {
            code: 'ORDER_NOT_FOUND',
            error: 'Order not found',
          },
          404,
        );
      }
      return c.json(detail as unknown as Record<string, unknown>, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async transitionOrderStatus(
    c: Context<AppEnv>,
    params: {
      id: string;
    },
    body: {
      toStatus: OrderStatus;
      expectedRowVersion?: number;
      reason?: string;
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          orderId: string;
          status: OrderStatus;
          rowVersion: number;
          externalDeliveryId?: string;
        },
        DomainError
      >
    >('TransitionOrderStatus', {
      orderId: params.id,
      ...body,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async streamOrderEvents(c: Context<AppEnv>, orderId: string) {
    try {
      const detail = await this.queryBus.ask<OrderDetailDto | null>('GetOrderById', {
        orderId,
      });
      if (!detail) {
        return c.json(
          {
            code: 'ORDER_NOT_FOUND',
            error: 'Order not found',
          },
          404,
        );
      }
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }

    const rawLastId = c.req.header('Last-Event-ID') ?? c.req.query('afterVersion') ?? '0';
    const afterVersion = Math.max(0, Number.parseInt(rawLastId, 10) || 0);
    const missedEvents = await this.queryBus.ask<OrderStreamEventDto[]>('GetOrderEventsSince', {
      orderId,
      afterVersion,
    });

    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        id: String(afterVersion),
        event: 'connected',
        data: JSON.stringify({
          orderId,
          connected: true,
        }),
      });

      for (const ev of missedEvents) {
        await stream.writeSSE({
          id: String(ev.version),
          event: ev.eventType,
          data: JSON.stringify(ev),
        });
      }

      if (c.req.query('closeAfterReplay') === 'true') {
        return;
      }

      let active = true;
      const cleanup = () => {
        active = false;
        this.eventBus.unsubscribe('OrderTransitioned', forwarder);
        this.eventBus.unsubscribe('OrderSettled', forwarder);
        this.eventBus.unsubscribe('OrderCancelledOrRejected', forwarder);
      };

      stream.onAbort(cleanup);

      const forwarder = async (event: {
        aggregateId: string;
        version: number;
        eventType: string;
        payload: unknown;
        occurredAt: Date;
      }) => {
        if (!active || event.aggregateId !== orderId) return;
        await stream.writeSSE({
          id: String(event.version),
          event: event.eventType,
          data: JSON.stringify({
            version: event.version,
            eventType: event.eventType,
            payload: event.payload,
            occurredAt: event.occurredAt.toISOString(),
          }),
        });
      };

      this.eventBus.subscribe('OrderTransitioned', forwarder);
      this.eventBus.subscribe('OrderSettled', forwarder);
      this.eventBus.subscribe('OrderCancelledOrRejected', forwarder);

      try {
        while (active) {
          await stream.sleep(15_000);
          if (!active) break;
          await stream.writeSSE({
            event: 'ping',
            data: new Date().toISOString(),
          });
        }
      } finally {
        cleanup();
      }
    });
  }

  async listOrders(
    c: Context<AppEnv>,
    query: {
      branchId?: string;
    },
  ) {
    const branchId = query.branchId ?? this.request.branchId;
    if (!branchId) {
      return c.json(
        {
          code: 'MISSING_BRANCH',
          error: 'branchId is required',
        },
        403,
      );
    }

    try {
      const orders = await this.queryBus.ask<PosOrderSummaryDto[]>('GetBranchOrders', {
        branchId,
      });

      return c.json(
        {
          orders: orders.map((order) => ({
            ...order,
            createdAt:
              order.createdAt instanceof Date
                ? order.createdAt.toISOString()
                : String(order.createdAt),
          })),
        },
        200,
      );
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async placeOrder(
    c: Context<AppEnv>,
    body: {
      clientOrderId?: string;
      diningTableId?: string;
      customerId?: string;
      orderSource: OrderChannel;
      items: CartLineInput[];
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          orderId: string;
          kdsTickets: KdsTicketOutput;
        },
        DomainError
      >
    >('PlacePosOrder', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value as unknown as Record<string, unknown>, 201);
  }

  async settleOrder(
    c: Context<AppEnv>,
    params: {
      id: string;
    },
    body: {
      paymentMethod: OrderPaymentMode;
      tipAmount: number;
      expectedRowVersion?: number;
    },
  ) {
    const res = await this.commandBus.dispatch<Result<void, DomainError>>('SettlePosOrder', {
      orderId: params.id,
      paymentMethod: body.paymentMethod,
      tipAmount: body.tipAmount,
      expectedRowVersion: body.expectedRowVersion,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
        orderId: params.id,
      },
      200,
    );
  }

  async syncPosOrders(
    c: Context<AppEnv>,
    body: {
      orders: OfflinePosOrderBatchItem[];
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          syncedCount: number;
          results: readonly {
            clientOrderId: string;
            orderId: string;
            status: 'SYNCED' | 'DUPLICATE_SKIPPED';
          }[];
        },
        DomainError
      >
    >('SyncPosOrders', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        syncedCount: res.value.syncedCount,
        results: res.value.results.map((r) => ({
          ...r,
        })),
      },
      200,
    );
  }

  async handleDeliveryWebhook(
    c: Context<AppEnv>,
    params: {
      provider: string;
    },
  ) {
    const rawBody = await c.req.text();
    const res = await this.commandBus.dispatch<
      Result<
        {
          acknowledged: true;
          orderId: string;
          status: OrderStatus;
        },
        DomainError
      >
    >('ProcessDeliveryWebhook', {
      provider: params.provider,
      headers: {
        'x-webhook-signature': c.req.header('x-webhook-signature'),
      },
      rawBody,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }
}
