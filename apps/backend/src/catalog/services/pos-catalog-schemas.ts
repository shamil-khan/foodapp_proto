import { z } from '@hono/zod-openapi';
import { MenuPricingModeSchema } from '@/catalog/services/catalog-schemas';

export const KdsTargetSchema = z.enum([
  'KITCHEN_SCREEN',
  'BAR_PRINTER',
  'PASTRY_STATION',
]);

export const CategoryParamSchema = z.object({
  categoryId: z.uuid().openapi({
    param: {
      name: 'categoryId',
      in: 'path',
    },
    example: '77777777-7777-4777-8777-777777777771',
  }),
});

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

export const CreateCategoryBodySchema = z
  .object({
    brandId: z.uuid().optional(),
    name: z.string().min(2).max(120),
    sortWeight: z.number().int().min(0).max(10000).optional(),
  })
  .openapi('CreateCategoryRequest');

export const CreateCategoryResponseSchema = z
  .object({
    categoryId: z.uuid(),
    name: z.string(),
  })
  .openapi('CreateCategoryResponse');

export const UpdateCategoryBodySchema = z
  .object({
    name: z.string().min(2).max(120).optional(),
    sortWeight: z.number().int().min(0).max(10000).optional(),
  })
  .openapi('UpdateCategoryRequest');

export const UpdateMenuItemBodySchema = z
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
  .openapi('UpdateMenuItemRequest');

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
  allergenFlags: z.array(z.string()),
  ingredientTags: z.array(z.string()),
  kdsTarget: KdsTargetSchema,
  isActive: z.boolean(),
  rowVersion: z.number().int(),
  modifiers: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      extraPrice: z.number(),
    }),
  ),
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
    menuSelectionMode: z.enum([
      'ALL_BRAND_ITEMS',
      'SELECTED_ITEMS_ONLY',
    ]),
    pricingPolicy: PricingPolicyResponseSchema,
    canManageBrandCatalog: z.boolean(),
    canManageBranchLocalItems: z.boolean(),
    canApprovePrices: z.boolean(),
    categories: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        sortWeight: z.number().int(),
      }),
    ),
    items: z.array(PosCatalogItemSchema),
  })
  .openapi('PosBranchCatalogResponse');
