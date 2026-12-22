import { createRoute, z } from '@hono/zod-openapi';
import {
  CatalogBadRequestResponse,
  CatalogConflictResponse,
  CatalogForbiddenResponse,
  CatalogNotFoundResponse,
  CatalogUnauthorizedResponse,
} from '@/catalog/services/catalog-pricing-schemas';
import { SuccessFlagResponseSchema } from '@/core/services/openapi-shared';

// OpenAPI schemas and route descriptors for POS menu category CRUD endpoints
export const CategoryParamSchema = z.object({
  categoryId: z.uuid().openapi({
    param: {
      name: 'categoryId',
      in: 'path',
    },
    example: '77777777-7777-4777-8777-777777777771',
  }),
});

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

export const listBrandCategoriesRoute = createRoute({
  method: 'get',
  path: '/categories',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'List active menu categories for the active brand',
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
      description: 'Brand categories',
      content: {
        'application/json': {
          schema: z.object({
            categories: z
              .array(
                z.object({
                  id: z.string(),
                  brandId: z.string(),
                  name: z.string(),
                  sortWeight: z.number(),
                }),
              )
              .readonly(),
          }),
        },
      },
    },
    401: CatalogUnauthorizedResponse,
    403: CatalogForbiddenResponse,
  },
});

export const createCategoryRoute = createRoute({
  method: 'post',
  path: '/categories',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Create a brand menu category',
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
          schema: CreateCategoryBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Menu category created',
      content: {
        'application/json': {
          schema: CreateCategoryResponseSchema,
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

export const updateCategoryRoute = createRoute({
  method: 'patch',
  path: '/categories/{categoryId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Update a brand menu category name or sort weight',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: CategoryParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpdateCategoryBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Menu category updated',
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

export const deleteCategoryRoute = createRoute({
  method: 'delete',
  path: '/categories/{categoryId}',
  tags: [
    'POS Catalog & Pricing',
  ],
  summary: 'Soft-delete an unused brand menu category',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: CategoryParamSchema,
  },
  responses: {
    200: {
      description: 'Menu category deleted',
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
