import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';
import {
  OrderChannelSchema,
  OrderIdParamSchema,
  OrderLineInputSchema,
  PaymentChannelModeSchema,
} from '@/orders/services/order-storefront-schemas';

// OpenAPI schemas and route descriptors for POS order placement, listing, settlement, and offline batch sync
export const KdsStationLineSlipResponseSchema = z.object({
  itemName: z.string(),
  qty: z.number(),
  mods: z.array(z.string()).readonly(),
  allergens: z.array(z.string()).readonly(),
});

export const PlacePosOrderResponseSchema = z
  .object({
    orderId: z.string(),
    kdsTickets: z.object({
      orderId: z.string(),
      branchId: z.string(),
      tableId: z.string().optional(),
      stationSlips: z.object({
        KITCHEN_SCREEN: z.array(KdsStationLineSlipResponseSchema),
        BAR_PRINTER: z.array(KdsStationLineSlipResponseSchema),
        PASTRY_STATION: z.array(KdsStationLineSlipResponseSchema),
      }),
    }),
  })
  .openapi('PlacePosOrderResponse');

export const PosOrderSummaryResponseSchema = z
  .object({
    id: z.string(),
    branchId: z.string(),
    currencyCode: z.string(),
    diningTableId: z.string().nullable(),
    orderSource: z.string(),
    status: z.string(),
    stateMachineCode: z.string(),
    paymentMethod: z.string(),
    subtotal: z.string(),
    vatTotal: z.string(),
    tipAmount: z.string(),
    totalAmount: z.string(),
    posReceiptNumber: z.string().nullable(),
    rowVersion: z.number(),
    latestMilestone: z.string(),
    createdAt: z.string(),
  })
  .openapi('PosOrderSummaryResponse');

export const SettlePosOrderResponseSchema = z
  .object({
    success: z.literal(true),
    orderId: z.string(),
  })
  .openapi('SettlePosOrderResponse');

export const SyncPosOrdersResponseSchema = z
  .object({
    syncedCount: z.number(),
    results: z
      .array(
        z.object({
          clientOrderId: z.string(),
          orderId: z.string(),
          status: z.enum([
            'SYNCED',
            'DUPLICATE_SKIPPED',
          ]),
        }),
      )
      .readonly(),
  })
  .openapi('SyncPosOrdersResponse');

export const PlacePosOrderBodySchema = z
  .object({
    clientOrderId: z.string().optional(),
    diningTableId: z.uuid().optional(),
    customerId: z.uuid().optional(),
    orderSource: OrderChannelSchema.default('DINE_IN'),
    items: z.array(OrderLineInputSchema).min(1),
  })
  .openapi('PlacePosOrderBody');

export const SettlePosOrderBodySchema = z
  .object({
    paymentMethod: PaymentChannelModeSchema,
    tipAmount: z.number().min(0).default(0),
    expectedRowVersion: z.number().int().min(1).optional(),
  })
  .openapi('SettlePosOrderBody');

export const SyncPosOrdersBodySchema = z
  .object({
    orders: z
      .array(
        z.object({
          clientOrderId: z.string().min(3).max(80),
          posTerminalId: z.string().min(2).max(40),
          posReceiptNumber: z.string().min(2).max(40),
          occurredAt: z.iso.datetime(),
          orderSource: OrderChannelSchema.default('POS'),
          paymentMethod: PaymentChannelModeSchema,
          diningTableId: z.uuid().optional(),
          customerId: z.uuid().optional(),
          tipAmount: z.number().min(0).optional(),
          items: z.array(OrderLineInputSchema).min(1),
        }),
      )
      .min(1)
      .max(50),
  })
  .openapi('SyncPosOrdersBody');

export const ListPosOrdersQuerySchema = z.object({
  branchId: z
    .uuid()
    .optional()
    .openapi({
      param: {
        name: 'branchId',
        in: 'query',
      },
    }),
});

export const placePosOrderRoute = createRoute({
  method: 'post',
  path: '/',
  tags: [
    'POS Orders',
  ],
  summary: 'Place an in-store POS order and generate KDS station tickets',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PlacePosOrderBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'POS order created',
      content: {
        'application/json': {
          schema: PlacePosOrderResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Item or branch not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const listPosOrdersRoute = createRoute({
  method: 'get',
  path: '/',
  tags: [
    'POS Orders',
  ],
  summary: 'List recent orders for the active POS branch',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: ListPosOrdersQuerySchema,
  },
  responses: {
    200: {
      description: 'Branch orders',
      content: {
        'application/json': {
          schema: z.object({
            orders: z.array(PosOrderSummaryResponseSchema),
          }),
        },
      },
    },
    400: {
      description: 'Missing tenant',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const settlePosOrderRoute = createRoute({
  method: 'post',
  path: '/{id}/settle',
  tags: [
    'POS Orders',
  ],
  summary: 'Settle an open POS order bill and trigger double-entry billing saga',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: OrderIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: SettlePosOrderBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Order settled',
      content: {
        'application/json': {
          schema: SettlePosOrderResponseSchema,
        },
      },
    },
    400: {
      description: 'Already settled or invalid input',
      content: {
        'application/json': {
          schema: z.union([
            ValidationErrorResponseSchema,
            DomainErrorResponseSchema,
          ]),
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Order not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Optimistic concurrency conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const syncPosOrdersRoute = createRoute({
  method: 'post',
  path: '/sync',
  tags: [
    'POS Orders',
  ],
  summary: 'Batch-sync offline POS orders (max 50) with clientOrderId deduplication',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: SyncPosOrdersBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Batch sync summary',
      content: {
        'application/json': {
          schema: SyncPosOrdersResponseSchema,
        },
      },
    },
    400: {
      description: 'Invalid batch',
      content: {
        'application/json': {
          schema: z.union([
            ValidationErrorResponseSchema,
            DomainErrorResponseSchema,
          ]),
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Item not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});
