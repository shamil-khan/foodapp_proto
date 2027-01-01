import { createRoute, z } from '@hono/zod-openapi';
import { BranchIdParamSchema } from '@/catalog/services/catalog-discovery-schemas';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

// Shared OpenAPI error response descriptors for POS catalog & pricing endpoints
export const CatalogBadRequestResponse = {
  description: 'Validation or domain rule error',
  content: {
    'application/json': {
      schema: z.union([
        ValidationErrorResponseSchema,
        DomainErrorResponseSchema,
      ]),
    },
  },
} as const;

export const CatalogUnauthorizedResponse = {
  description: 'Unauthorized',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const CatalogForbiddenResponse = {
  description: 'Forbidden',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const CatalogNotFoundResponse = {
  description: 'Not found',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const CatalogConflictResponse = {
  description: 'Conflict',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const MenuPricingModeSchema = z.enum([
  'CENTRAL_LOCKED',
  'BRANCH_DIRECT',
  'BRANCH_APPROVAL_REQUIRED',
  'THRESHOLD_HYBRID',
]);

export const ItemIdParamSchema = z.object({
  itemId: z.uuid().openapi({
    param: {
      name: 'itemId',
      in: 'path',
    },
  }),
});

export const PricingPolicyQuerySchema = z.object({
  brandId: z
    .uuid()
    .optional()
    .openapi({
      param: {
        name: 'brandId',
        in: 'query',
      },
    }),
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

export const PricingPolicyResponseSchema = z
  .object({
    menuPricingMode: MenuPricingModeSchema,
    maxDirectPriceDeltaPercent: z.number(),
    allowBranchLocalItems: z.boolean(),
    maxDirectOrderDiscountPercent: z.number(),
    allowFullCompWaiveOff: z.boolean(),
    requireReasonForCompOrDiscount: z.boolean(),
    maxDirectRefundAmount: z.number(),
  })
  .openapi('PricingPolicyResponse');

export const UpsertPricingPolicyBodySchema = z.object({
  brandId: z.uuid().optional(),
  branchId: z.uuid().nullable().optional(),
  menuPricingMode: MenuPricingModeSchema,
  maxDirectPriceDeltaPercent: z.number().min(0).max(100),
  allowBranchLocalItems: z.boolean(),
  maxDirectOrderDiscountPercent: z.number().min(0).max(100),
  allowFullCompWaiveOff: z.boolean(),
  requireReasonForCompOrDiscount: z.boolean(),
  maxDirectRefundAmount: z.number().min(0),
});

export const UpsertBranchCatalogOverrideBodySchema = z.object({
  isIncluded: z.boolean().optional(),
  isAvailable: z.boolean().optional(),
  proposedPrice: z.number().min(0).nullable().optional(),
});

export const ReviewPriceOverrideBodySchema = z.object({
  decision: z.enum([
    'APPROVED',
    'REJECTED',
  ]),
  reviewNote: z.string().max(255).optional(),
});

export const getPricingPolicyRoute = createRoute({
  method: 'get',
  path: '/pricing-policy',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Get effective brand or branch pricing policy',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: PricingPolicyQuerySchema,
  },
  responses: {
    200: {
      description: 'Effective pricing policy',
      content: {
        'application/json': {
          schema: PricingPolicyResponseSchema,
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const upsertPricingPolicyRoute = createRoute({
  method: 'put',
  path: '/pricing-policy',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Configure brand-wide or branch-level pricing workflow and POS floor discount/comp caps',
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
          schema: UpsertPricingPolicyBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Pricing policy saved',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const upsertBranchCatalogOverrideRoute = createRoute({
  method: 'put',
  path: '/branches/{branchId}/menu/{itemId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Set branch item opt-in/availability or propose/apply branch price override',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema.merge(ItemIdParamSchema),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpsertBranchCatalogOverrideBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Branch menu override saved',
      content: {
        'application/json': {
          schema: z.object({
            approvalStatus: z.enum([
              'NONE',
              'PENDING',
              'APPROVED',
              'REJECTED',
            ]),
          }),
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const reviewPriceOverrideRoute = createRoute({
  method: 'post',
  path: '/branches/{branchId}/menu/{itemId}/review',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Approve or reject a pending branch price override proposal',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema.merge(ItemIdParamSchema),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: ReviewPriceOverrideBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Price override reviewed',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const PresetIdParamSchema = z.object({
  presetId: z.uuid().openapi({
    param: {
      name: 'presetId',
      in: 'path',
    },
  }),
});

export const BrandDiscountPresetSchema = z
  .object({
    id: z.string(),
    brandId: z.string(),
    label: z.string(),
    discountType: z.enum([
      'PERCENTAGE',
      'FIXED_AMOUNT',
    ]),
    discountValue: z.string(),
    isActive: z.boolean(),
    sortOrder: z.number(),
  })
  .openapi('BrandDiscountPreset');

export const listBrandDiscountPresetsRoute = createRoute({
  method: 'get',
  path: '/discount-presets',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'List quick POS floor discount presets for the active brand',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: z.object({
      brandId: z
        .uuid()
        .optional()
        .openapi({
          param: {
            name: 'brandId',
            in: 'query',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'Brand discount presets',
      content: {
        'application/json': {
          schema: z.object({
            enableCustomerDiscounts: z.boolean(),
            presets: z.array(BrandDiscountPresetSchema),
          }),
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const createBrandDiscountPresetRoute = createRoute({
  method: 'post',
  path: '/discount-presets',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Create a quick POS floor discount preset',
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
          schema: z.object({
            brandId: z.uuid().optional(),
            label: z.string().min(2).max(80),
            discountType: z.enum([
              'PERCENTAGE',
              'FIXED_AMOUNT',
            ]),
            discountValue: z.string().regex(/^\d+(\.\d{1,2})?$/),
            sortOrder: z.number().int().min(0).max(999).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Discount preset created',
      content: {
        'application/json': {
          schema: z.object({
            presetId: z.string(),
          }),
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const updateBrandDiscountPresetRoute = createRoute({
  method: 'patch',
  path: '/discount-presets/{presetId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Update a quick POS floor discount preset',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: PresetIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            label: z.string().min(2).max(80).optional(),
            discountType: z
              .enum([
                'PERCENTAGE',
                'FIXED_AMOUNT',
              ])
              .optional(),
            discountValue: z
              .string()
              .regex(/^\d+(\.\d{1,2})?$/)
              .optional(),
            isActive: z.boolean().optional(),
            sortOrder: z.number().int().min(0).max(999).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Discount preset updated',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});

export const deleteBrandDiscountPresetRoute = createRoute({
  method: 'delete',
  path: '/discount-presets/{presetId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Soft-delete a quick POS floor discount preset',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: PresetIdParamSchema,
  },
  responses: {
    200: {
      description: 'Discount preset deleted',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: CatalogBadRequestResponse,
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
    404: CatalogNotFoundResponse,
    409: CatalogConflictResponse,
  },
});
