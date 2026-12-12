import { CUSTOMER_PERMISSIONS, PLATFORM_ADMIN_PERMISSIONS, TENANT_PERMISSIONS } from '@foodapp/db';
import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
} from '@/core/services/openapi-shared';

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

export const TenantPermissionSchema = z.enum(TENANT_PERMISSIONS).openapi('TenantPermission');

export const PermissionSchema = z
  .enum([
    ...TENANT_PERMISSIONS,
    ...CUSTOMER_PERMISSIONS,
    ...PLATFORM_ADMIN_PERMISSIONS,
  ])
  .openapi('Permission');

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
          schema: z.record(z.string(), z.unknown()),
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
          schema: z.record(z.string(), z.unknown()),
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
