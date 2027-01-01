import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
} from '@/core/services/openapi-shared';
import {
  BrandOwnerPermissionSchema,
  BrandPermissionSchema,
} from '@/iam/services/auth/iam-auth-schemas';

// Shared OpenAPI error response descriptors for custom role management endpoints
export const RoleBadRequestResponse = {
  description: 'Bad request or domain rule error',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const RoleUnauthorizedResponse = {
  description: 'Unauthorized',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const RoleForbiddenResponse = {
  description: 'Forbidden',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const RoleNotFoundResponse = {
  description: 'Not found',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const RoleConflictResponse = {
  description: 'Conflict',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const PermissionRiskPolicySchema = z
  .object({
    code: z.string(),
    label: z.string(),
    description: z.string(),
    requiresConsent: z.boolean(),
    requiresAuditReason: z.boolean(),
    sortOrder: z.number().int(),
  })
  .openapi('PermissionRiskPolicy');

export const BrandPermissionCatalogEntrySchema = z
  .object({
    key: BrandOwnerPermissionSchema,
    group: z.enum([
      'BRAND_BRANCH',
      'CATALOG_PRICING',
      'POS_ORDERS',
      'LEDGER_TEAM',
    ]),
    moduleKey: z.string(),
    label: z.string(),
    description: z.string(),
    riskLevel: z.string(),
    isOwnerOnly: z.boolean().optional(),
    riskLabel: z.string(),
    riskDescription: z.string(),
    requiresConsent: z.boolean(),
    requiresAuditReason: z.boolean(),
  })
  .openapi('BrandPermissionCatalogEntry');

export const StaffRoleItemSchema = z
  .object({
    id: z.uuid(),
    brandId: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    isSystemRole: z.boolean(),
    permissions: z.array(BrandOwnerPermissionSchema),
  })
  .openapi('StaffRoleItem');

export const ListRolesQuerySchema = z.object({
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

export const RoleIdParamSchema = z.object({
  roleId: z.uuid().openapi({
    param: {
      name: 'roleId',
      in: 'path',
    },
  }),
});

export const CreateStaffRoleBodySchema = z
  .object({
    brandId: z.uuid().optional(),
    name: z.string().min(2).max(50).openapi({
      example: 'EVENING_FLOOR_LEAD',
    }),
    description: z.string().max(255).optional(),
    permissions: z.array(BrandPermissionSchema).min(1),
    consentAcknowledged: z.boolean().optional(),
    auditReason: z.string().max(500).optional(),
  })
  .openapi('CreateStaffRoleBody');

export const UpdateStaffRoleBodySchema = z
  .object({
    name: z.string().min(2).max(50).optional(),
    description: z.string().max(255).nullable().optional(),
    permissions: z.array(BrandPermissionSchema).min(1),
    consentAcknowledged: z.boolean().optional(),
    auditReason: z.string().max(500).nullable().optional(),
  })
  .openapi('UpdateStaffRoleBody');

export const listAssignablePermissionsRoute = createRoute({
  method: 'get',
  path: '/pos/roles/permissions',
  tags: [
    'IAM & Roles',
  ],
  summary: 'List all delegable tenant permissions and grouped catalog metadata',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Available tenant permissions and catalog',
      content: {
        'application/json': {
          schema: z.object({
            permissions: z.array(BrandPermissionSchema),
            riskPolicies: z.array(PermissionRiskPolicySchema),
            catalog: z.array(BrandPermissionCatalogEntrySchema),
          }),
        },
      },
    },
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
  },
});

export const listStaffRolesRoute = createRoute({
  method: 'get',
  path: '/pos/roles',
  tags: [
    'IAM & Roles',
  ],
  summary: 'List predefined and custom roles for a brand',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: ListRolesQuerySchema,
  },
  responses: {
    200: {
      description: 'Brand roles with rights',
      content: {
        'application/json': {
          schema: z.object({
            roles: z.array(StaffRoleItemSchema),
          }),
        },
      },
    },
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
  },
});

export const createStaffRoleRoute = createRoute({
  method: 'post',
  path: '/pos/roles',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Create a custom role (rights cannot exceed actor permissions)',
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
          schema: CreateStaffRoleBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Custom role created',
      content: {
        'application/json': {
          schema: z.object({
            roleId: z.uuid(),
            name: z.string(),
            permissions: z.array(BrandPermissionSchema),
          }),
        },
      },
    },
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
  },
});

export const updateStaffRoleRoute = createRoute({
  method: 'patch',
  path: '/pos/roles/{roleId}',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Update custom role (predefined system roles are immutable)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpdateStaffRoleBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Role updated',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
  },
});

export const deleteStaffRoleRoute = createRoute({
  method: 'delete',
  path: '/pos/roles/{roleId}',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Delete a custom role (predefined system roles are immutable)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: 'Role deleted',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
  },
});
