import { PLATFORM_SUPPORT_SCOPES } from '@foodapp/db';
import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

export const PlatformSupportScopeSchema = z
  .enum(PLATFORM_SUPPORT_SCOPES)
  .openapi('PlatformSupportScope');

export const SupportTicketSchema = z
  .object({
    id: z.uuid(),
    brandId: z.uuid(),
    branchId: z.uuid().nullable(),
    requestedByStaffId: z.uuid(),
    approvedByStaffId: z.uuid().nullable(),
    approvedAt: z.string().nullable(),
    assignedPlatformUserId: z.uuid().nullable(),
    scopePermission: z.string(),
    reason: z.string(),
    attachmentUrl: z.string().nullable(),
    attachmentNote: z.string().nullable(),
    status: z.enum([
      'PENDING_APPROVAL',
      'APPROVED',
      'REVOKED',
      'EXPIRED',
    ]),
    expiresAt: z.string(),
  })
  .openapi('SupportTicket');

export const CreateSupportTicketBodySchema = z
  .object({
    brandId: z.uuid().optional(),
    branchId: z.uuid().nullable().optional(),
    assignedPlatformUserId: z.uuid().nullable().optional(),
    scopePermission: PlatformSupportScopeSchema,
    reason: z.string().min(5).max(500),
    attachmentUrl: z.url().nullable().optional(),
    attachmentNote: z.string().max(1000).nullable().optional(),
    expiresInHours: z.number().int().min(1).max(24).default(4),
  })
  .openapi('CreateSupportTicketBody');

export const TicketIdParamSchema = z.object({
  ticketId: z.uuid().openapi({
    param: {
      name: 'ticketId',
      in: 'path',
    },
  }),
});

export const ListSupportTicketsQuerySchema = z.object({
  brandId: z
    .uuid()
    .optional()
    .openapi({
      param: {
        name: 'brandId',
        in: 'query',
      },
    }),
});

export const createSupportTicketRoute = createRoute({
  method: 'post',
  path: '/',
  tags: [
    'Brand Support Authorization',
  ],
  summary:
    'Create and approve a time-bound JIT support ticket (with optional catalog menu photo/note)',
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
          schema: CreateSupportTicketBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Approved JIT support ticket created',
      content: {
        'application/json': {
          schema: z.object({
            ticketId: z.uuid(),
            status: z.literal('APPROVED'),
            expiresAt: z.string(),
          }),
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

export const listSupportTicketsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: [
    'Brand Support Authorization',
  ],
  summary: 'List JIT support tickets for the active brand',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: ListSupportTicketsQuerySchema,
  },
  responses: {
    200: {
      description: 'Brand JIT support tickets',
      content: {
        'application/json': {
          schema: z.object({
            tickets: z.array(SupportTicketSchema),
          }),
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

export const revokeSupportTicketRoute = createRoute({
  method: 'patch',
  path: '/{ticketId}/revoke',
  tags: [
    'Brand Support Authorization',
  ],
  summary: 'Immediately revoke an active JIT support ticket',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: TicketIdParamSchema,
  },
  responses: {
    200: {
      description: 'Support ticket revoked',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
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
      description: 'Ticket not found',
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
