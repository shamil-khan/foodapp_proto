import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { CartLineInput } from '@/orders/application/cart-service';
import type { PosOrderSummaryDto } from '@/orders/application/pos/get-branch-orders-query-handler';
import type {
  OfflinePosOrderBatchItem,
  SyncPosOrdersResultDto,
} from '@/orders/application/pos/sync-pos-orders-command-handler';
import type { OrderChannel, OrderPaymentMode } from '@/orders/domain/order-events';

export interface PosOrderSummaryHttpDto extends Omit<PosOrderSummaryDto, 'createdAt'> {
  readonly createdAt: string;
}

export interface PosOrdersListHttpDto {
  readonly orders: PosOrderSummaryHttpDto[];
}

// Thin HTTP controller for POS order listing, placement, bill settlement, offline sync & 3PL webhooks
export class OrderPosController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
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
      const orders = await this.queryBus.ask('GetBranchOrders', {
        branchId,
      });

      const responseBody: PosOrdersListHttpDto = {
        orders: orders.map((order) => ({
          id: order.id,
          branchId: order.branchId,
          currencyCode: order.currencyCode,
          diningTableId: order.diningTableId,
          orderSource: order.orderSource,
          status: order.status,
          stateMachineCode: order.stateMachineCode,
          paymentMethod: order.paymentMethod,
          subtotal: order.subtotal,
          vatTotal: order.vatTotal,
          tipAmount: order.tipAmount,
          totalAmount: order.totalAmount,
          posReceiptNumber: order.posReceiptNumber,
          rowVersion: order.rowVersion,
          latestMilestone: order.latestMilestone,
          createdAt:
            order.createdAt instanceof Date
              ? order.createdAt.toISOString()
              : String(order.createdAt),
        })),
      };
      return c.json(responseBody, 200);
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
    const res = await this.commandBus.dispatch('PlacePosOrder', {
      diningTableId: body.diningTableId,
      customerId: body.customerId,
      orderSource: body.orderSource,
      items: body.items,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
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
    const res = await this.commandBus.dispatch('SettlePosOrder', {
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
    const res = await this.commandBus.dispatch('SyncPosOrders', {
      orders: body.orders,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    const responseBody: SyncPosOrdersResultDto = {
      syncedCount: res.value.syncedCount,
      results: Array.from(res.value.results),
    };
    return c.json(responseBody, 200);
  }

  async handleDeliveryWebhook(
    c: Context<AppEnv>,
    params: {
      provider: string;
    },
  ) {
    const rawBody = await c.req.text();
    const res = await this.commandBus.dispatch('ProcessDeliveryWebhook', {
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
