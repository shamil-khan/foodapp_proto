import { createRoute, z } from '@hono/zod-openapi';
import { DomainErrorResponseSchema } from '@/core/services/openapi-shared';
import { OrderStatusSchema } from '@/orders/services/order-storefront-schemas';

export const DeliveryWebhookResponseSchema = z
  .object({
    acknowledged: z.literal(true),
    orderId: z.string(),
    status: OrderStatusSchema,
  })
  .openapi('DeliveryWebhookResponse');

// OpenAPI route descriptor for inbound 3PL courier status webhooks
export const deliveryWebhookRoute = createRoute({
  method: 'post',
  path: '/{provider}',
  tags: [
    'Delivery Webhooks',
  ],
  summary: 'Inbound normalized 3PL courier status webhook (Stuart, Uber Direct, Gophr)',
  request: {
    params: z.object({
      provider: z
        .string()
        .min(2)
        .max(40)
        .openapi({
          param: {
            name: 'provider',
            in: 'path',
          },
        }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.record(z.string(), z.unknown()),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Webhook processed',
      content: {
        'application/json': {
          schema: DeliveryWebhookResponseSchema,
        },
      },
    },
    400: {
      description: 'Malformed webhook payload',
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
