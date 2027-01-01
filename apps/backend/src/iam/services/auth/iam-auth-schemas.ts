import {
  BRAND_OWNER_PERMISSIONS,
  BRAND_PERMISSIONS,
  CUSTOMER_PERMISSIONS,
  type Permission,
  PLATFORM_ADMIN_PERMISSIONS,
  PLATFORM_PERMISSION_REGISTRY,
} from '@foodapp/db';
import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
} from '@/core/services/openapi-shared';

// Reusable 400 error response descriptor for IAM OpenAPI routes
const BadRequestResponse = {
  description: 'Bad request or domain rule error',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

// Reusable 401 error response descriptor for IAM OpenAPI routes
const UnauthorizedResponse = {
  description: 'Unauthorized',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

// Reusable 403 error response descriptor for IAM OpenAPI routes
const ForbiddenResponse = {
  description: 'Forbidden',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

// Reusable 404 error response descriptor for IAM OpenAPI routes
const NotFoundResponse = {
  description: 'Not found',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

// Reusable 409 error response descriptor for IAM OpenAPI routes
const ConflictResponse = {
  description: 'Conflict',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

// Combined non-empty permission tuple built without spread operators for Zod enum validation
const ALL_PERMISSIONS_TUPLE = (BRAND_OWNER_PERMISSIONS as readonly Permission[])
  .concat(CUSTOMER_PERMISSIONS)
  .concat(PLATFORM_ADMIN_PERMISSIONS) as unknown as readonly [
  Permission,
  ...Permission[],
];

export const BrandPermissionSchema = z.enum(BRAND_PERMISSIONS).openapi('BrandPermission');

export const BrandOwnerPermissionSchema = z
  .enum(BRAND_OWNER_PERMISSIONS)
  .openapi('BrandOwnerPermission');

export const PermissionSchema = z.enum(ALL_PERMISSIONS_TUPLE).openapi('Permission');

export const PosLoginBodySchema = z
  .object({
    brandHandle: z
      .string()
      .min(2)
      .max(63)
      .regex(/^[a-z0-9-]+$/i, 'Brand handle must contain only letters, numbers, and hyphens')
      .optional()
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
    brandId: z.uuid(),
    brandHandle: z.string(),
    activeBranchId: z.string(),
    activeBranchKey: z.string(),
    roleId: z.string(),
    roleName: z.string(),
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

export const CustomerPhoneAuthResponseSchema = z
  .object({
    success: z.literal(true),
    token: z.string(),
    customer: z.object({
      customerId: z.uuid(),
      phoneNumber: z.string(),
      name: z.string(),
      permissions: z.array(PermissionSchema),
    }),
  })
  .openapi('CustomerPhoneAuthResponse');

export const PlatformAdminAuthResponseSchema = z
  .object({
    success: z.literal(true),
    token: z.string(),
    admin: z.object({
      platformStaffId: z.uuid(),
      email: z.email(),
      name: z.string(),
      permissions: z.array(PermissionSchema),
    }),
  })
  .openapi('PlatformAdminAuthResponse');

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
    fullName: z.string().optional(),
    preferredName: z.string().nullable().optional(),
    email: z.email(),
    roleName: z.string(),
    brandId: z.uuid().optional(),
    branchId: z.string().optional(),
    roleId: z.string().optional(),
    permissions: z.array(PermissionSchema),
  })
  .openapi('ActiveActorProfile');

export const loginPosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/auth/login',
  tags: [
    'IAM',
  ],
  summary: 'Authenticate POS staff by host subdomain or brandHandle and issue 12h shift JWT',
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    401: UnauthorizedResponse,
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
          schema: CustomerPhoneAuthResponseSchema,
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
          schema: PlatformAdminAuthResponseSchema,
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

export const PlatformPermissionRegistryEntrySchema = z
  .object({
    group: z.string(),
    label: z.string(),
    description: z.string(),
    riskLevel: z.enum([
      'STANDARD',
      'OPERATIONAL',
      'FINANCIAL',
      'ADMINISTRATIVE',
    ]),
  })
  .openapi('PlatformPermissionRegistryEntry');

export const PlatformRoleSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    isSystemRole: z.boolean(),
    permissions: z.array(z.enum(PLATFORM_ADMIN_PERMISSIONS)),
  })
  .openapi('PlatformRoleSummary');

export const listPlatformRolesRoute = createRoute({
  method: 'get',
  path: '/admin/roles',
  tags: [
    'Platform Admin',
  ],
  summary: 'List system and custom internal platform staff roles and permission registry',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Platform roles and registry',
      content: {
        'application/json': {
          schema: z
            .object({
              roles: z.array(PlatformRoleSummarySchema),
              registry: z.record(z.string(), PlatformPermissionRegistryEntrySchema),
            })
            .openapi('ListPlatformRolesResponse'),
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

export const createPlatformRoleRoute = createRoute({
  method: 'post',
  path: '/admin/roles',
  tags: [
    'Platform Admin',
  ],
  summary: 'Create a custom internal platform staff role',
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
            name: z.string().min(3).max(64),
            description: z.string().max(255).nullable().optional(),
            permissions: z.array(z.enum(PLATFORM_ADMIN_PERMISSIONS)).min(1),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Platform role created',
      content: {
        'application/json': {
          schema: z.object({
            roleId: z.string(),
            name: z.string(),
            permissions: z.array(z.enum(PLATFORM_ADMIN_PERMISSIONS)),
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

export const updatePlatformRoleRoute = createRoute({
  method: 'patch',
  path: '/admin/roles/{roleId}',
  tags: [
    'Platform Admin',
  ],
  summary: 'Update a custom internal platform staff role',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      roleId: z.uuid().openapi({
        param: {
          name: 'roleId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            name: z.string().min(3).max(64).optional(),
            description: z.string().max(255).nullable().optional(),
            permissions: z.array(z.enum(PLATFORM_ADMIN_PERMISSIONS)).min(1),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Platform role updated',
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

export const deletePlatformRoleRoute = createRoute({
  method: 'delete',
  path: '/admin/roles/{roleId}',
  tags: [
    'Platform Admin',
  ],
  summary: 'Soft-delete an unused custom internal platform staff role',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      roleId: z.uuid().openapi({
        param: {
          name: 'roleId',
          in: 'path',
        },
      }),
    }),
  },
  responses: {
    200: {
      description: 'Platform role deleted',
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

export const assignPlatformStaffRoleRoute = createRoute({
  method: 'post',
  path: '/admin/staff/{userId}/role',
  tags: [
    'Platform Admin',
  ],
  summary: 'Assign a PlatformStaffRole bundle to an internal PLATFORM_ADMIN user',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      userId: z.uuid().openapi({
        param: {
          name: 'userId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            platformStaffRoleId: z.uuid(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Platform staff role assigned',
      content: {
        'application/json': {
          schema: z.object({
            userId: z.string(),
            platformStaffRoleId: z.string(),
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

export const PlatformStaffUserSummarySchema = z
  .object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    platformStaffRoleId: z.string().nullable(),
    banned: z.boolean(),
  })
  .openapi('PlatformStaffUserSummary');

export const listPlatformStaffRoute = createRoute({
  method: 'get',
  path: '/admin/staff',
  tags: [
    'Platform Admin',
  ],
  summary: 'List internal PLATFORM_ADMIN users for role assignment',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Internal platform staff users',
      content: {
        'application/json': {
          schema: z
            .object({
              staff: z.array(PlatformStaffUserSummarySchema),
            })
            .openapi('ListPlatformStaffResponse'),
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

export { PLATFORM_PERMISSION_REGISTRY };
