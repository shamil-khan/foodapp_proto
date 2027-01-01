import { createRoute, z } from '@hono/zod-openapi';
import {
  CountryCodeSchema,
  DomainErrorResponseSchema,
  PaginationQuerySchema,
} from '@/core/services/openapi-shared';

// Public storefront dish discovery and branch menu snapshot OpenAPI schemas
export const BranchIdParamSchema = z.object({
  branchId: z.uuid().openapi({
    param: {
      name: 'branchId',
      in: 'path',
    },
  }),
});

export const DiscoveryDishItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    effectivePrice: z.number(),
    basePrice: z.number(),
    vatRate: z.string(),
    allergenFlags: z.array(z.string()).readonly(),
    ingredientTags: z.array(z.string()).readonly(),
    imageUrl: z.string().nullable(),
    categoryId: z.string(),
    categoryName: z.string(),
    brandId: z.string(),
    brandName: z.string(),
    brandHandle: z.string(),
    brandLogoUrl: z.string().nullable(),
    countryCode: z.string(),
    currencyCode: z.string(),
    branchId: z.string(),
    branchName: z.string(),
    branchKey: z.string(),
    city: z.string(),
    cityKey: z.string(),
    county: z.string().nullable(),
    postcodeSector: z.string(),
    brandType: z.string(),
    averagePrepTimeMinutes: z.number(),
    supportsTakeaway: z.boolean(),
    supportsPlatformDelivery: z.boolean(),
  })
  .openapi('DiscoveryDishItem');

export const CompiledCatalogSnapshotResponseSchema = z
  .object({
    brandId: z.string(),
    branchId: z.string(),
    brandName: z.string(),
    countryCode: z.string(),
    currencyCode: z.string(),
    branchName: z.string(),
    postcodeSector: z.string(),
    versionHash: z.string(),
    generatedAt: z.string(),
    categories: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          sortWeight: z.number(),
          items: z
            .array(
              z.object({
                id: z.string(),
                name: z.string(),
                description: z.string().nullable(),
                basePrice: z.number(),
                effectivePrice: z.number(),
                vatRate: z.number(),
                allergenFlags: z.array(z.string()).readonly(),
                ingredientTags: z.array(z.string()).readonly(),
                kdsTarget: z.enum([
                  'KITCHEN_SCREEN',
                  'BAR_PRINTER',
                  'PASTRY_STATION',
                ]),
                imageUrl: z.string().nullable(),
                isBranchLocal: z.boolean(),
                modifiers: z
                  .array(
                    z.object({
                      id: z.string(),
                      name: z.string(),
                      extraPrice: z.number(),
                    }),
                  )
                  .readonly(),
              }),
            )
            .readonly(),
        }),
      )
      .readonly(),
  })
  .openapi('CompiledCatalogSnapshotResponse');

export const discoverDishesRoute = createRoute({
  method: 'get',
  path: '/discovery/items',
  tags: [
    'Catalog',
  ],
  summary:
    'Discover online-serving dishes across brands with skip/take pagination, location filters, #tags, and branch lock',
  request: {
    query: PaginationQuerySchema.extend({
      countryCode: CountryCodeSchema.optional().openapi({
        param: {
          name: 'countryCode',
          in: 'query',
        },
      }),
      city: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'city',
            in: 'query',
          },
        }),
      county: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'county',
            in: 'query',
          },
        }),
      postcode: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'postcode',
            in: 'query',
          },
        }),
      q: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'q',
            in: 'query',
          },
        }),
      tag: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'tag',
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
    }),
  },
  responses: {
    200: {
      description: 'Paginated cross-brand dish feed',
      content: {
        'application/json': {
          schema: z.object({
            items: z.array(DiscoveryDishItemSchema).readonly(),
            total: z.number().int(),
            skip: z.number().int(),
            take: z.number().int(),
            hasMore: z.boolean(),
          }),
        },
      },
    },
  },
});

export const getBranchMenuSnapshotRoute = createRoute({
  method: 'get',
  path: '/branches/{branchId}/menu',
  tags: [
    'Catalog',
  ],
  summary:
    'Fetch compiled branch menu snapshot with optional ingredient hashtag filter (?tag=#cheese)',
  request: {
    params: BranchIdParamSchema,
    query: z.object({
      tag: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'tag',
            in: 'query',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'Compiled branch menu',
      content: {
        'application/json': {
          schema: CompiledCatalogSnapshotResponseSchema,
        },
      },
    },
    404: {
      description: 'Branch menu not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});
