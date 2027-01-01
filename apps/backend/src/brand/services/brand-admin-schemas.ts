import { createRoute, z } from '@hono/zod-openapi';
import { RegisterBrandBodySchema } from '@/brand/services/brand-storefront-schemas';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

export const AdminBrandSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    handle: z.string(),
    countryCode: z.string(),
    currencyCode: z.string(),
    isActiveOverride: z.boolean(),
    brandType: z.string(),
    isPayoutHeld: z.boolean(),
    branchCount: z.number(),
    createdAt: z.string(),
  })
  .openapi('AdminBrandSummary');

export const CreateBrandByAdminResponseSchema = z
  .object({
    brandId: z.string(),
    brandHandle: z.string(),
    branchId: z.string(),
    ownerStaffId: z.string(),
  })
  .openapi('CreateBrandByAdminResponse');

// OpenAPI route descriptors for PLATFORM_ADMIN brand oversight endpoints
export const listAdminBrandsRoute = createRoute({
  method: 'get',
  path: '/brands',
  tags: [
    'Platform Admin',
  ],
  summary: 'List all active and suspended brands for platform oversight (PLATFORM_ADMIN only)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: z.object({
      search: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'search',
            in: 'query',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'All platform brands',
      content: {
        'application/json': {
          schema: z
            .object({
              brands: z.array(AdminBrandSummarySchema),
            })
            .openapi('AdminBrandsListResponse'),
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

export const createBrandByAdminRoute = createRoute({
  method: 'post',
  path: '/brands',
  tags: [
    'Platform Admin',
  ],
  summary: 'Provision a new brand and initial branch (PLATFORM_ADMIN only)',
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
          schema: RegisterBrandBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Brand provisioned',
      content: {
        'application/json': {
          schema: CreateBrandByAdminResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation or domain rule error',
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
      description: 'Handle taken',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const updateBrandStatusByAdminRoute = createRoute({
  method: 'patch',
  path: '/brands/{brandId}/status',
  tags: [
    'Platform Admin',
  ],
  summary: 'Activate or suspend a brand tenant (PLATFORM_ADMIN only)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      brandId: z.uuid().openapi({
        param: {
          name: 'brandId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            isActive: z.boolean(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Status updated',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: {
      description: 'Validation or domain rule error',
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
