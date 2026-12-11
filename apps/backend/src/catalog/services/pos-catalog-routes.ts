import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import {
  BranchCatalogParamSchema,
  CategoryParamSchema,
  CreateCategoryBodySchema,
  CreateCategoryResponseSchema,
  ItemParamSchema,
  PosBranchCatalogResponseSchema,
  PricingPolicyQuerySchema,
  PricingPolicyResponseSchema,
  UpdateCategoryBodySchema,
  UpdateMenuItemBodySchema,
  UpsertItemModifiersBodySchema,
  UpsertItemModifiersResponseSchema,
} from '@/catalog/services/pos-catalog-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

const BadRequestUnionSchema = z.union([
  ValidationErrorResponseSchema,
  DomainErrorResponseSchema,
]);

const getBranchCatalogRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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
      description: 'Branch not found',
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

const getPricingPolicyRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

const createCategoryRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

const updateCategoryRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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
      description: 'Category not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Duplicate category name',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

const deleteCategoryRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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
      description: 'Category not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Category has active menu items',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

const updateMenuItemRoute = createRoute({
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
          schema: UpdateMenuItemBodySchema,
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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
      description: 'Item or category not found',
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

const deleteMenuItemRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

const upsertModifiersRoute = createRoute({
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
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export function mountPosCatalogManagementRoutes(router: OpenAPIHono<AppEnv>): void {
  const manageGuard = guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:items:manage',
    ),
  );
  const readGuard = guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:catalog-override',
      'catalog:items:manage',
      'catalog:price:update',
      'catalog:price:approve',
      'pricing:policy:manage',
    ),
  );

  router.get('/branches/:branchId/items', readGuard);
  router.get('/pricing-policy', readGuard);
  router.post('/categories', manageGuard);
  router.patch('/categories/:categoryId', manageGuard);
  router.delete('/categories/:categoryId', manageGuard);
  router.patch('/items/:itemId', manageGuard);
  router.delete('/items/:itemId', manageGuard);
  router.put('/items/:itemId/modifiers', manageGuard);

  router.openapi(getBranchCatalogRoute, (c) =>
    c.var.di.get('posCatalogController').getPosBranchCatalog(c, c.req.valid('param')),
  );
  router.openapi(getPricingPolicyRoute, (c) =>
    c.var.di.get('posCatalogController').getPricingPolicy(c, c.req.valid('query')),
  );
  router.openapi(createCategoryRoute, (c) =>
    c.var.di.get('posCatalogController').createCategory(c, c.req.valid('json')),
  );
  router.openapi(updateCategoryRoute, (c) =>
    c.var.di
      .get('posCatalogController')
      .updateCategory(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteCategoryRoute, (c) =>
    c.var.di.get('posCatalogController').deleteCategory(c, c.req.valid('param')),
  );
  router.openapi(updateMenuItemRoute, (c) =>
    c.var.di
      .get('posCatalogController')
      .updateMenuItem(c, c.req.valid('param'), c.req.valid('json')),
  );
  router.openapi(deleteMenuItemRoute, (c) =>
    c.var.di.get('posCatalogController').deleteMenuItem(c, c.req.valid('param')),
  );
  router.openapi(upsertModifiersRoute, (c) =>
    c.var.di
      .get('posCatalogController')
      .upsertItemModifiers(c, c.req.valid('param'), c.req.valid('json')),
  );
}
