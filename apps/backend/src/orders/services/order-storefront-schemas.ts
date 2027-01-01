import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

// Shared order channel, status, payment mode, and storefront cart/checkout OpenAPI schemas
export const OrderChannelSchema = z.enum([
  'DINE_IN',
  'TAKEAWAY',
  'ONLINE_DELIVERY',
  'POS',
]);

export const OrderStatusSchema = z.enum([
  'PENDING_PAYMENT',
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'PACKING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
]);

export const PaymentChannelModeSchema = z.enum([
  'CASH',
  'COD',
  'CARD_TERMINAL',
  'ONLINE_GATEWAY',
  'LOYALTY_POINTS',
]);

export const LoyaltyWalletScopeSchema = z.enum([
  'PLATFORM',
  'MERCHANT',
]);

export const OrderLineInputSchema = z
  .object({
    catalogItemId: z.uuid(),
    quantity: z.number().int().min(1),
    modifierIds: z.array(z.uuid()).readonly().optional(),
  })
  .openapi('OrderLineInput');

export const OrderIdParamSchema = z.object({
  id: z.uuid().openapi({
    param: {
      name: 'id',
      in: 'path',
    },
  }),
});

export const CartBranchParamSchema = z.object({
  branchId: z.uuid().openapi({
    param: {
      name: 'branchId',
      in: 'path',
    },
  }),
});

export const StoredCustomerCartResponseSchema = z
  .object({
    userId: z.string(),
    branchId: z.string(),
    orderSource: OrderChannelSchema,
    promoCode: z.string().optional(),
    lines: z.array(OrderLineInputSchema).readonly(),
    updatedAt: z.string(),
  })
  .openapi('StoredCustomerCartResponse');

export const PreviewOrderResponseSchema = z
  .object({
    branchId: z.string(),
    currencyCode: z.string(),
    subtotal: z.string(),
    vatTotal: z.string(),
    deliveryFee: z.string(),
    promoDiscount: z.string(),
    totalAmount: z.string(),
    allowLoyaltyEarn: z.boolean(),
    allowLoyaltyRedeem: z.boolean(),
  })
  .openapi('PreviewOrderResponse');

export const CheckoutOrderResponseSchema = z
  .object({
    orderId: z.string(),
    currencyCode: z.string(),
    status: OrderStatusSchema,
    totalAmount: z.string(),
    gatewayReference: z.string().optional(),
  })
  .openapi('CheckoutOrderResponse');

export const CustomerOrderSummaryResponseSchema = z
  .object({
    id: z.string(),
    branchId: z.string(),
    currencyCode: z.string(),
    orderSource: z.string(),
    status: z.string(),
    paymentMethod: z.string(),
    subtotal: z.string(),
    vatTotal: z.string(),
    deliveryFee: z.string(),
    loyaltyDiscount: z.string(),
    totalAmount: z.string(),
    createdAt: z.string(),
  })
  .openapi('CustomerOrderSummaryResponse');

export const OrderDetailLineResponseSchema = z
  .object({
    id: z.string(),
    catalogItemId: z.string().nullable(),
    itemName: z.string(),
    quantity: z.number(),
    frozenPrice: z.string(),
    vatRateSnapshot: z.string(),
    vatAmountSnapshot: z.string(),
    allergenFlagsSnapshot: z.array(z.string()).readonly(),
    modifiersSnapshot: z.unknown(),
  })
  .openapi('OrderDetailLineResponse');

export const OrderDetailResponseSchema = z
  .object({
    id: z.string(),
    branchId: z.string(),
    currencyCode: z.string(),
    customerId: z.string().nullable(),
    orderSource: z.string(),
    status: z.string(),
    stateMachineCode: z.string(),
    paymentMethod: z.string(),
    subtotal: z.string(),
    vatTotal: z.string(),
    deliveryFee: z.string(),
    loyaltyDiscount: z.string(),
    totalAmount: z.string(),
    deliveryProviderCode: z.string().nullable(),
    externalDeliveryId: z.string().nullable(),
    providerPayloadSnapshot: z.record(z.string(), z.unknown()).nullable(),
    rowVersion: z.number(),
    items: z.array(OrderDetailLineResponseSchema).readonly(),
  })
  .openapi('OrderDetailResponse');

export const TransitionOrderStatusResponseSchema = z
  .object({
    orderId: z.string(),
    status: OrderStatusSchema,
    rowVersion: z.number(),
    externalDeliveryId: z.string().optional(),
  })
  .openapi('TransitionOrderStatusResponse');

export const UpsertCartBodySchema = z
  .object({
    orderSource: OrderChannelSchema.default('ONLINE_DELIVERY'),
    promoCode: z.string().max(40).optional(),
    mergeWithExisting: z.boolean().optional(),
    lines: z.array(OrderLineInputSchema),
  })
  .openapi('UpsertCartBody');

export const PreviewOrderBodySchema = z
  .object({
    branchId: z.uuid(),
    orderSource: OrderChannelSchema.default('ONLINE_DELIVERY'),
    promoCode: z.string().max(40).optional(),
    items: z.array(OrderLineInputSchema).min(1),
  })
  .openapi('PreviewOrderBody');

export const CheckoutOrderBodySchema = z
  .object({
    branchId: z.uuid(),
    orderSource: OrderChannelSchema.default('ONLINE_DELIVERY'),
    paymentMethod: PaymentChannelModeSchema,
    paymentToken: z.string().max(120).optional(),
    promoCode: z.string().max(40).optional(),
    loyaltyPointsToRedeem: z.number().int().min(1).optional(),
    loyaltyWalletScope: LoyaltyWalletScopeSchema.optional(),
    items: z.array(OrderLineInputSchema).optional(),
  })
  .openapi('CheckoutOrderBody');

export const TransitionOrderBodySchema = z
  .object({
    toStatus: OrderStatusSchema,
    expectedRowVersion: z.number().int().min(1).optional(),
    reason: z.string().max(255).optional(),
  })
  .openapi('TransitionOrderBody');

export const getCartRoute = createRoute({
  method: 'get',
  path: '/cart/{branchId}',
  tags: [
    'Storefront Orders',
  ],
  summary: 'Fetch authenticated customer Redis cart for a branch',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: CartBranchParamSchema,
  },
  responses: {
    200: {
      description: 'Customer cart',
      content: {
        'application/json': {
          schema: StoredCustomerCartResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized customer session',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden: Business staff accounts cannot manage customer carts',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const upsertCartRoute = createRoute({
  method: 'put',
  path: '/cart/{branchId}',
  tags: [
    'Storefront Orders',
  ],
  summary: 'Save or merge guest cart items into Redis cart (24h TTL)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: CartBranchParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpsertCartBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Updated cart',
      content: {
        'application/json': {
          schema: StoredCustomerCartResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation error',
      content: {
        'application/json': {
          schema: ValidationErrorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized customer session',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden: Business staff accounts cannot manage customer carts',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const previewOrderRoute = createRoute({
  method: 'post',
  path: '/preview',
  tags: [
    'Storefront Orders',
  ],
  summary: 'Authoritatively price items, promos, delivery fee, and sample territorial VAT',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PreviewOrderBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Authoritative order quote',
      content: {
        'application/json': {
          schema: PreviewOrderResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation or promo error',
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
      description: 'Branch, item, or promo not found',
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

export const checkoutOrderRoute = createRoute({
  method: 'post',
  path: '/checkout',
  tags: [
    'Storefront Orders',
  ],
  summary: 'Authoritative idempotent storefront checkout with loyalty holds and gateway capture',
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
          schema: CheckoutOrderBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Order placed',
      content: {
        'application/json': {
          schema: CheckoutOrderResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation or capability error',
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
      description: 'Forbidden or credit limit exceeded',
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
      description: 'Branch closed or concurrent idempotency lock',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const listMyOrdersRoute = createRoute({
  method: 'get',
  path: '/me',
  tags: [
    'Storefront Orders',
  ],
  summary: 'List order history for the authenticated customer',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Customer orders',
      content: {
        'application/json': {
          schema: z.object({
            orders: z.array(CustomerOrderSummaryResponseSchema),
          }),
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
  },
});

export const getOrderDetailRoute = createRoute({
  method: 'get',
  path: '/{id}',
  tags: [
    'Orders',
  ],
  summary: 'Get order details with immutable line modifier & VAT snapshots',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: OrderIdParamSchema,
  },
  responses: {
    200: {
      description: 'Order details',
      content: {
        'application/json': {
          schema: OrderDetailResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation or domain error',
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const transitionOrderStatusRoute = createRoute({
  method: 'patch',
  path: '/{id}/status',
  tags: [
    'Orders',
  ],
  summary: 'Advance or cancel/reject order using branch-assigned named state machine',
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
          schema: TransitionOrderBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Order status updated',
      content: {
        'application/json': {
          schema: TransitionOrderStatusResponseSchema,
        },
      },
    },
    400: {
      description: 'Invalid transition',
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
      description: 'Optimistic lock conflict or terminal state',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});
