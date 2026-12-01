import { CUSTOMER_PERMISSIONS, PLATFORM_ADMIN_PERMISSIONS, TENANT_PERMISSIONS } from '@foodapp/db';
import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

export const TenantPermissionSchema = z.enum(TENANT_PERMISSIONS).openapi('TenantPermission');

export const PermissionSchema = z
  .enum([
    ...TENANT_PERMISSIONS,
    ...CUSTOMER_PERMISSIONS,
    ...PLATFORM_ADMIN_PERMISSIONS,
  ])
  .openapi('Permission');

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

export const PosLoginBodySchema = z
  .object({
    brandHandle: z
      .string()
      .min(2)
      .max(63)
      .regex(/^[a-z0-9-]+$/i, 'Brand handle must contain only letters, numbers, and hyphens')
      .openapi({
        example: 'pizza-hut',
      }),
    identifier: z.string().min(1).optional().openapi({
      example: 'tom',
    }),
    email: z.email().optional().openapi({
      example: 'tom@pizza-hut.com',
    }),
    password: z.string().min(1).openapi({
      example: 'Password123!',
    }),
    branchId: z.uuid().optional(),
  })
  .refine((data) => Boolean(data.identifier || data.email), {
    message: 'Either identifier or email is required',
  })
  .openapi('PosLoginBody');

export const CustomerPhoneLoginBodySchema = z
  .object({
    phoneNumber: z.string().min(7).max(30).openapi({
      example: '+447700900123',
    }),
    name: z.string().min(1).max(100).optional(),
  })
  .openapi('CustomerPhoneLoginBody');

export const PlatformAdminLoginBodySchema = z
  .object({
    email: z.email().openapi({
      example: 'john@example.com',
    }),
    password: z.string().min(1).openapi({
      example: 'Admin1234!',
    }),
  })
  .openapi('PlatformAdminLoginBody');

export const CreatePosStaffBodySchema = z
  .object({
    restaurantId: z.uuid().optional(),
    name: z.string().min(2).max(100),
    username: z
      .string()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9._-]+$/i, 'Username must be alphanumeric with dots, underscores, or hyphens'),
    password: z.string().min(6).max(100),
    branchId: z.uuid(),
    roleId: z.uuid(),
  })
  .openapi('CreatePosStaffBody');

export const SwitchBranchBodySchema = z
  .object({
    targetBranchId: z.uuid(),
  })
  .openapi('SwitchBranchBody');

export const StaffAssignedBranchSchema = z.object({
  branchId: z.uuid(),
  branchName: z.string(),
  branchKey: z.string(),
  city: z.string(),
  cityKey: z.string(),
  roleId: z.string(),
  roleName: z.string(),
  isPrimary: z.boolean(),
});

export const PosStaffClaimsSchema = z
  .object({
    staffId: z.uuid(),
    restaurantId: z.uuid(),
    brandHandle: z.string(),
    activeBranchId: z.string(),
    activeBranchKey: z.string(),
    roleId: z.string(),
    role: z.enum([
      'OWNER',
      'ADMIN',
      'MANAGER',
      'ORDER_TAKER',
    ]),
    name: z.string(),
    email: z.email(),
    permissions: z.array(PermissionSchema),
    assignedBranches: z.array(StaffAssignedBranchSchema),
  })
  .openapi('PosStaffClaims');

export const PosLoginResponseSchema = z
  .object({
    success: z.literal(true),
    token: z.string(),
    staff: PosStaffClaimsSchema,
  })
  .openapi('PosLoginResponse');

export const ActiveActorProfileSchema = z
  .object({
    id: z.uuid(),
    source: z.enum([
      'ANONYMOUS',
      'CUSTOMER',
      'POS_STAFF',
      'PLATFORM_STAFF',
    ]),
    name: z.string(),
    email: z.email(),
    role: z.string(),
    restaurantId: z.uuid().optional(),
    branchId: z.string().optional(),
    roleId: z.string().optional(),
    permissions: z.array(PermissionSchema),
  })
  .openapi('ActiveActorProfile');

export const StaffRoleItemSchema = z
  .object({
    id: z.uuid(),
    restaurantId: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    isSystemRole: z.boolean(),
    permissions: z.array(TenantPermissionSchema),
  })
  .openapi('StaffRoleItem');

export const ListRolesQuerySchema = z.object({
  restaurantId: z
    .uuid()
    .optional()
    .openapi({
      param: {
        name: 'restaurantId',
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
    restaurantId: z.uuid().optional(),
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

export const loginPosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/auth/login',
  tags: [
    'IAM',
  ],
  summary: 'Authenticate POS staff by brand handle and issue 12h shift JWT + assigned branches',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PosLoginBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Authenticated POS staff session',
      content: {
        'application/json': {
          schema: PosLoginResponseSchema,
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
      description: 'Invalid credentials',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Tenant suspended or no branch assigned',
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

export const switchPosBranchRoute = createRoute({
  method: 'post',
  path: '/pos/auth/switch-branch',
  tags: [
    'IAM',
  ],
  summary: 'Switch active branch on the single POS shift cookie and refresh branch permissions',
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
          schema: SwitchBranchBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Switched branch session',
      content: {
        'application/json': {
          schema: PosLoginResponseSchema,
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
      description: 'Target branch not assigned',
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

export const logoutPosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/auth/logout',
  tags: [
    'IAM',
  ],
  summary: 'Clear POS staff shift cookie session',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Shift session cleared',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
  },
});

export const getCurrentActorRoute = createRoute({
  method: 'get',
  path: '/me',
  tags: [
    'IAM',
  ],
  summary: 'Get currently authenticated actor, active branchId, and effective permissions',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Active actor profile',
      content: {
        'application/json': {
          schema: z.object({
            actor: ActiveActorProfileSchema,
          }),
        },
      },
    },
    401: {
      description: 'Not authenticated',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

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
      description: 'Missing staff:roles:manage right',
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
      description: 'Forbidden or privilege escalation denied',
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
      description: 'Role exists',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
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
      description: 'System role locked or privilege escalation denied',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Role not found',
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
      description: 'System role locked',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Role not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Role in use',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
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
      description: 'Forbidden or privilege escalation denied',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Staff or role not found',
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

export const loginCustomerPhoneRoute = createRoute({
  method: 'post',
  path: '/auth/customer/phone-login',
  tags: [
    'IAM',
  ],
  summary: 'Prototype mobile-number customer login (issues CUSTOMER Bearer JWT)',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: CustomerPhoneLoginBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Authenticated customer session',
      content: {
        'application/json': {
          schema: z.record(z.string(), z.unknown()),
        },
      },
    },
    400: {
      description: 'Invalid mobile number',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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

export const loginPlatformAdminRoute = createRoute({
  method: 'post',
  path: '/admin/auth/login',
  tags: [
    'Platform Admin',
  ],
  summary: 'Authenticate platform-provisioned PLATFORM_ADMIN staff',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PlatformAdminLoginBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Authenticated platform admin session',
      content: {
        'application/json': {
          schema: z.record(z.string(), z.unknown()),
        },
      },
    },
    400: {
      description: 'Bad request',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    401: {
      description: 'Invalid credentials',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    403: {
      description: 'Suspended account',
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
    400: {
      description: 'Bad request',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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

export const createPosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/staff',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Provision a new brand staff member with username and password (no email required)',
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
          }),
        },
      },
    },
    400: {
      description: 'Validation error',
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
      description: 'Forbidden or privilege escalation denied',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Role not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
    409: {
      description: 'Username already taken',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const resolveIpGeoRoute = createRoute({
  method: 'get',
  path: '/geo/ip',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Resolve approximate UK city/county/postcode sector from IP headers with UK fallback',
  responses: {
    200: {
      description: 'Approximate UK location',
      content: {
        'application/json': {
          schema: z.object({
            city: z.string(),
            county: z.string().nullable(),
            postcodeSector: z.string(),
            country: z.literal('United Kingdom'),
            source: z.enum([
              'IP_HEADER',
              'UK_DEFAULT',
            ]),
          }),
        },
      },
    },
  },
});

export const CustomerAddressBodySchema = z.object({
  label: z.string().min(1).max(60),
  recipientName: z.string().min(1).max(100),
  city: z.string().min(2).max(80),
  county: z.string().max(80).nullable().optional(),
  postcodeSector: z.string().min(2).max(20),
  streetAddress: z.string().min(4).max(255),
  isDefault: z.boolean().optional(),
});

export const CustomerSavedSearchBodySchema = z.object({
  searchType: z
    .enum([
      'DISH',
      'BRAND',
      'TAG',
    ])
    .default('DISH'),
  queryText: z.string().max(120).default(''),
  city: z.string().max(80).nullable().optional(),
  county: z.string().max(80).nullable().optional(),
  postcodeSector: z.string().max(20).nullable().optional(),
  tag: z.string().max(60).nullable().optional(),
});

export const CustomerFavoriteBodySchema = z.object({
  targetType: z.enum([
    'BRAND',
    'BRANCH',
    'DISH',
  ]),
  targetId: z.uuid(),
  titleSnapshot: z.string().min(1).max(140),
  subtitleSnapshot: z.string().max(200).nullable().optional(),
  imageUrlSnapshot: z.string().max(500).nullable().optional(),
  brandHandle: z.string().max(63).nullable().optional(),
  branchId: z.uuid().nullable().optional(),
  cityKey: z.string().max(63).nullable().optional(),
  branchKey: z.string().max(63).nullable().optional(),
});

export const getCustomerPreferencesRoute = createRoute({
  method: 'get',
  path: '/customer/preferences',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Fetch customer saved delivery addresses, recent searches (max 25), and favorites',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Customer preferences snapshot',
      content: {
        'application/json': {
          schema: z.record(z.string(), z.unknown()),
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

export const createCustomerAddressRoute = createRoute({
  method: 'post',
  path: '/customer/addresses',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Save a UK delivery address for the authenticated customer',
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
          schema: CustomerAddressBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Address created',
      content: {
        'application/json': {
          schema: z.object({
            addressId: z.uuid(),
          }),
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

export const deleteCustomerAddressRoute = createRoute({
  method: 'delete',
  path: '/customer/addresses/{addressId}',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Soft-delete a saved delivery address',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      addressId: z.uuid().openapi({
        param: {
          name: 'addressId',
          in: 'path',
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'Address deleted',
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
      description: 'Address not found',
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

export const saveCustomerSearchRoute = createRoute({
  method: 'post',
  path: '/customer/saved-searches',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Upsert a recent search or location filter (capped at 25 per customer)',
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
          schema: CustomerSavedSearchBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Search saved',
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

export const toggleCustomerFavoriteRoute = createRoute({
  method: 'post',
  path: '/customer/favorites',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Toggle a brand, branch, or dish favorite for the authenticated customer',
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
          schema: CustomerFavoriteBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Favorite toggled',
      content: {
        'application/json': {
          schema: z.object({
            favorited: z.boolean(),
          }),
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

export const syncGuestCustomerDataRoute = createRoute({
  method: 'post',
  path: '/customer/sync-guest',
  tags: [
    'Customer Preferences',
  ],
  summary: 'One-shot merge of guest localStorage addresses, searches, and favorites upon login',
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
            addresses: z.array(CustomerAddressBodySchema).optional(),
            savedSearches: z.array(CustomerSavedSearchBodySchema).optional(),
            favorites: z.array(CustomerFavoriteBodySchema).optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Guest data merged',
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
