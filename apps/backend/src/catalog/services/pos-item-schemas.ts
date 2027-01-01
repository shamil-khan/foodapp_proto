import { createRoute, z } from '@hono/zod-openapi';
import {
  CatalogBadRequestResponse,
  CatalogConflictResponse,
  CatalogForbiddenResponse,
  CatalogNotFoundResponse,
  CatalogUnauthorizedResponse,
  PricingPolicyResponseSchema,
} from '@/catalog/services/catalog-pricing-schemas';
import { SuccessFlagResponseSchema } from '@/core/services/openapi-shared';

// OpenAPI schemas and route descriptors for POS branch catalog read model, items, and modifiers
export const KdsTargetSchema = z.enum([
  'KITCHEN_SCREEN',
  'BAR_PRINTER',
  'PASTRY_STATION',
]);

export const ItemParamSchema = z.object({
  itemId: z.uuid().openapi({
    param: {
      name: 'itemId',
      in: 'path',
    },
    example: '88888888-8888-4888-8888-888888888881',
  }),
});

export const BranchCatalogParamSchema = z.object({
  branchId: z.uuid().openapi({
    param: {
      name: 'branchId',
      in: 'path',
    },
    example: '33333333-3333-4333-8333-333333333331',
  }),
});

export const CreateCatalogItemBodySchema = z.object({
  brandId: z.uuid().optional(),
  categoryId: z.uuid(),
  branchId: z.uuid().nullable().optional(),
  name: z.string().min(2).max(120),
  description: z.string().optional(),
  basePrice: z.number().min(0),
  vatRate: z.number().min(0).max(100).optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  allergenFlags: z.array(z.string()).optional(),
  ingredientTags: z.array(z.string()).optional(),
  kdsTarget: KdsTargetSchema.optional(),
});

export const UpdateCatalogItemBodySchema = z
  .object({
    categoryId: z.uuid().optional(),
    name: z.string().min(2).max(140).optional(),
    description: z.string().max(1000).nullable().optional(),
    basePrice: z.number().nonnegative().optional(),
    vatRate: z.number().min(0).max(100).optional(),
    imageUrl: z.string().max(500).nullable().optional(),
    allergenFlags: z.array(z.string().max(40)).optional(),
    ingredientTags: z.array(z.string().max(40)).optional(),
    kdsTarget: KdsTargetSchema.optional(),
    isActive: z.boolean().optional(),
    expectedRowVersion: z.number().int().positive().optional(),
  })
  .openapi('UpdateCatalogItemRequest');

export const UpsertItemModifiersBodySchema = z
  .object({
    modifiers: z
      .array(
        z.object({
          id: z.uuid().optional(),
          name: z.string().min(1).max(100),
          extraPrice: z.number().min(0),
        }),
      )
      .max(50),
  })
  .openapi('UpsertItemModifiersRequest');

export const UpsertItemModifiersResponseSchema = z
  .object({
    modifiers: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        extraPrice: z.number(),
      }),
    ),
  })
  .openapi('UpsertItemModifiersResponse');

export const PosCatalogItemSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid(),
  categoryName: z.string(),
  branchId: z.uuid().nullable(),
  isBranchLocal: z.boolean(),
  name: z.string(),
  description: z.string().nullable(),
  basePrice: z.number(),
  effectivePrice: z.number(),
  vatRate: z.number(),
  imageUrl: z.string().nullable(),
  allergenFlags: z.array(z.string()).readonly(),
  ingredientTags: z.array(z.string()).readonly(),
  kdsTarget: KdsTargetSchema,
  isActive: z.boolean(),
  rowVersion: z.number().int(),
  modifiers: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        extraPrice: z.number(),
      }),
    )
    .readonly(),
  override: z.object({
    isIncluded: z.boolean(),
    isAvailable: z.boolean(),
    priceOverride: z.number().nullable(),
    pendingPriceOverride: z.number().nullable(),
    approvalStatus: z.enum([
      'NONE',
      'PENDING',
      'APPROVED',
      'REJECTED',
    ]),
    reviewNote: z.string().nullable(),
  }),
});

export const PosBranchCatalogResponseSchema = z
  .object({
    brandId: z.uuid(),
    branchId: z.uuid(),
    branchName: z.string(),
    currencyCode: z.string(),
    catalogSelectionMode: z.enum([
      'OPT_OUT_DEFAULT',
      'OPT_IN_ONLY',
    ]),
    pricingPolicy: PricingPolicyResponseSchema,
    canManageBrandCatalog: z.boolean(),
    canManageBranchLocalItems: z.boolean(),
    canApprovePrices: z.boolean(),
    categories: z
      .array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          sortWeight: z.number().int(),
        }),
      )
      .readonly(),
    items: z.array(PosCatalogItemSchema).readonly(),
  })
  .openapi('PosBranchCatalogResponse');

export const getBranchCatalogRoute = createRoute({
  method: 'get',
  path: '/branches/{branchId}/items',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Get complete POS branch catalog including inactive, excluded, modifiers, and overrides',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchCatalogParamSchema,
  },
  responses: {
    200: {
      description: 'Complete POS branch catalog',
      content: {
        'application/json': {
          schema: PosBranchCatalogResponseSchema,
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

export const createCatalogItemRoute = createRoute({
  method: 'post',
  path: '/items',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Create a brand-wide or branch-local menu item with ingredient hashtags',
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
          schema: CreateCatalogItemBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Menu item created',
      content: {
        'application/json': {
          schema: z.object({
            catalogItemId: z.string(),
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

export const updateCatalogItemRoute = createRoute({
  method: 'patch',
  path: '/items/{itemId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Update menu item fields or active status',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: ItemParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpdateCatalogItemBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Menu item updated',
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

export const deleteCatalogItemRoute = createRoute({
  method: 'delete',
  path: '/items/{itemId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Soft-delete a menu item and its modifiers/overrides',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: ItemParamSchema,
  },
  responses: {
    200: {
      description: 'Menu item deleted',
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

export const upsertModifiersRoute = createRoute({
  method: 'put',
  path: '/items/{itemId}/modifiers',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Replace or upsert modifier options on a menu item',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: ItemParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpsertItemModifiersBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Menu item modifiers updated',
      content: {
        'application/json': {
          schema: UpsertItemModifiersResponseSchema,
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
