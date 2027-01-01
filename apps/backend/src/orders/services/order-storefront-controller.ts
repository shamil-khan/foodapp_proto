import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { AppEnv } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import { getAmbientRequest } from '@/core/di/core-tokens';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type {
  CartLineInput,
  CartStorePort,
  StoredCustomerCart,
} from '@/orders/application/cart-service';
import type { OrderDetailDto } from '@/orders/application/pos/get-order-by-id-query-handler';
import type { CustomerOrderSummaryDto } from '@/orders/application/storefront/list-customer-orders-query-handler';
import type {
  OrderChannel,
  OrderLoyaltyScope,
  OrderPaymentMode,
  OrderStatus,
} from '@/orders/domain/order-events';

export interface CustomerOrdersListHttpDto {
  readonly orders: CustomerOrderSummaryDto[];
}

// Thin HTTP controller for storefront cart, order preview, checkout, customer history, detail & SSE stream
export class OrderStorefrontController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly cartStore: CartStorePort;
  private readonly eventBus: EventBus;

  constructor(
    commandBus: CommandBus,
    queryBus: QueryBus,
    cartStore: CartStorePort,
    eventBus: EventBus,
  ) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.cartStore = cartStore;
    this.eventBus = eventBus;
  }

  async getCart(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
  ) {
    if (getAmbientRequest().actorSource === 'ANONYMOUS') {
      return c.json(
        {
          code: 'UNAUTHORIZED',
          error: 'Customer session required',
        },
        401,
      );
    }
    if (getAmbientRequest().actorSource !== 'CUSTOMER') {
      return c.json(
        {
          code: 'FORBIDDEN',
          error: 'Business staff accounts cannot manage customer carts',
        },
        403,
      );
    }

    const cart = await this.cartStore.getCart(getAmbientRequest().actorId, params.branchId);
    const responseBody: StoredCustomerCart = cart ?? {
      userId: getAmbientRequest().actorId,
      branchId: params.branchId,
      orderSource: 'ONLINE_DELIVERY',
      lines: [],
      updatedAt: new Date().toISOString(),
    };
    return c.json(responseBody, 200);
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
    if (getAmbientRequest().actorSource === 'ANONYMOUS') {
      return c.json(
        {
          code: 'UNAUTHORIZED',
          error: 'Customer session required',
        },
        401,
      );
    }
    if (getAmbientRequest().actorSource !== 'CUSTOMER') {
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
        userId: getAmbientRequest().actorId,
        branchId: params.branchId,
        orderSource: body.orderSource,
        promoCode: body.promoCode,
        guestLines: body.lines,
      });
      return c.json(merged, 200);
    }

    const cart: StoredCustomerCart = {
      userId: getAmbientRequest().actorId,
      branchId: params.branchId,
      orderSource: body.orderSource,
      promoCode: body.promoCode,
      lines: body.lines,
      updatedAt: new Date().toISOString(),
    };
    await this.cartStore.saveCart(cart);
    return c.json(cart, 200);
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
    const res = await this.commandBus.dispatch('PreviewOrder', {
      branchId: body.branchId,
      orderSource: body.orderSource,
      promoCode: body.promoCode,
      items: body.items,
    });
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
    const res = await this.commandBus.dispatch('CheckoutOrder', {
      branchId: body.branchId,
      orderSource: body.orderSource,
      paymentMethod: body.paymentMethod,
      paymentToken: body.paymentToken,
      promoCode: body.promoCode,
      loyaltyPointsToRedeem: body.loyaltyPointsToRedeem,
      loyaltyWalletScope: body.loyaltyWalletScope,
      idempotencyKey,
      items: body.items,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async listMyOrders(c: Context<AppEnv>) {
    if (getAmbientRequest().actorSource !== 'CUSTOMER') {
      return c.json(
        {
          code: 'FORBIDDEN',
          error: 'Customer session required',
        },
        403,
      );
    }
    const orders = await this.queryBus.ask('ListCustomerOrders', {
      customerId: getAmbientRequest().actorId,
    });
    const responseBody: CustomerOrdersListHttpDto = {
      orders,
    };
    return c.json(responseBody, 200);
  }

  async getOrderDetail(
    c: Context<AppEnv>,
    params: {
      id: string;
    },
  ) {
    try {
      const detail: OrderDetailDto | null = await this.queryBus.ask('GetOrderById', {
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
      return c.json(detail, 200);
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
    const res = await this.commandBus.dispatch('TransitionOrderStatus', {
      orderId: params.id,
      toStatus: body.toStatus,
      expectedRowVersion: body.expectedRowVersion,
      reason: body.reason,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async streamOrderEvents(c: Context<AppEnv>, orderId: string) {
    try {
      const detail = await this.queryBus.ask('GetOrderById', {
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
    const missedEvents = await this.queryBus.ask('GetOrderEventsSince', {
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
}
