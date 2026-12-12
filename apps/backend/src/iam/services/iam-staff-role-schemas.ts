import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
} from '@/core/services/openapi-shared';
import { TenantPermissionSchema } from '@/iam/services/iam-auth-schemas';

const BadRequestResponse = {
  description: 'Bad request or domain rule error',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const UnauthorizedResponse = {
  description: 'Unauthorized',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const ForbiddenResponse = {
  description: 'Forbidden',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const NotFoundResponse = {
  description: 'Not found',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const ConflictResponse = {
  description: 'Conflict',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const DirectPermissionRuleSchema = z
  .object({
    permission: TenantPermissionSchema,
    effect: z
      .enum([
        'ALLOW',
        'DENY',
      ])
      .default('ALLOW'),
    reason: z.string().max(255).optional(),
    validFrom: z.iso.datetime().optional(),
    expiresAt: z.iso.datetime().optional(),
  })
  .openapi('DirectPermissionRule');

export const CreatePosStaffBodySchema = z
  .object({
    brandId: z.uuid().optional(),
    name: z.string().min(2).max(100),
    username: z
      .string()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9._-]+$/i, 'Username must be alphanumeric with dots, underscores, or hyphens'),
    password: z.string().min(6).max(100),
    staffCode: z
      .string()
      .regex(/^[0-9]{2,12}$/, 'Staff code must be 2 to 12 numeric digits')
      .optional()
      .openapi({
        example: '102',
      }),
    pin: z
      .string()
      .regex(/^[0-9]{4,6}$/, 'PIN must be 4 to 6 numeric digits')
      .optional()
      .openapi({
        example: '1234',
      }),
    branchId: z.uuid(),
    roleId: z.uuid(),
  })
  .openapi('CreatePosStaffBody');

export const StaffRoleItemSchema = z
  .object({
    id: z.uuid(),
    brandId: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    isSystemRole: z.boolean(),
    permissions: z.array(TenantPermissionSchema),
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

export const StaffIdParamSchema = z.object({
  staffId: z.uuid().openapi({
    param: {
      name: 'staffId',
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
    permissions: z.array(TenantPermissionSchema).min(1),
  })
  .openapi('CreateStaffRoleBody');

export const UpdateStaffRoleBodySchema = z
  .object({
    name: z.string().min(2).max(50).optional(),
    description: z.string().max(255).nullable().optional(),
    permissions: z.array(TenantPermissionSchema).min(1),
  })
  .openapi('UpdateStaffRoleBody');

export const AssignStaffBranchAccessBodySchema = z
  .object({
    branchId: z.uuid().optional(),
    roleId: z.uuid(),
    directPermissions: z.array(TenantPermissionSchema).optional(),
    directRules: z.array(DirectPermissionRuleSchema).optional(),
    isPrimary: z.boolean().optional(),
  })
  .openapi('AssignStaffBranchAccessBody');

export const listAssignablePermissionsRoute = createRoute({
  method: 'get',
  path: '/pos/roles/rights',
  tags: [
    'IAM & Roles',
  ],
  summary: 'List all system-defined tenant rights and grouped catalog metadata',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Available tenant rights and catalog',
      content: {
        'application/json': {
          schema: z.object({
            rights: z.array(TenantPermissionSchema),
            catalog: z.array(z.record(z.string(), z.unknown())),
          }),
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
            permissions: z.array(TenantPermissionSchema),
          }),
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});

export const deleteStaffRoleRoute = createRoute({
  method: 'delete',
  path: '/pos/roles/{roleId}',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Soft-delete a custom role (predefined system roles are immutable)',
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});

export const assignStaffBranchAccessRoute = createRoute({
  method: 'patch',
  path: '/pos/staff/{staffId}/branch-access',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Assign a role and optional ALLOW/DENY direct rules to a staff member on a branch',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: StaffIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: AssignStaffBranchAccessBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Staff branch access updated',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});

export const listPosStaffRoute = createRoute({
  method: 'get',
  path: '/pos/staff',
  tags: [
    'IAM & Roles',
  ],
  summary: 'List active staff members and branch assignments for the brand',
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
      description: 'Brand staff list',
      content: {
        'application/json': {
          schema: z.object({
            staff: z.array(z.record(z.string(), z.unknown())),
          }),
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});

export const createPosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/staff',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Provision a new brand staff member with username, password, and optional numeric PIN',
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
          schema: CreatePosStaffBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Staff member created',
      content: {
        'application/json': {
          schema: z.object({
            staffId: z.uuid(),
            username: z.string(),
            staffCode: z.string().nullable(),
          }),
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});
