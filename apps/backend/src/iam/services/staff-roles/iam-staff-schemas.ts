import { createRoute, z } from '@hono/zod-openapi';
import { SuccessFlagResponseSchema } from '@/core/services/openapi-shared';
import { TenantPermissionSchema } from '@/iam/services/auth/iam-auth-schemas';
import {
  ListRolesQuerySchema,
  RoleBadRequestResponse,
  RoleConflictResponse,
  RoleForbiddenResponse,
  RoleNotFoundResponse,
  RoleUnauthorizedResponse,
} from '@/iam/services/staff-roles/iam-role-schemas';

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

export const StaffIdParamSchema = z.object({
  staffId: z.uuid().openapi({
    param: {
      name: 'staffId',
      in: 'path',
    },
  }),
});

export const AssignStaffBranchAccessBodySchema = z
  .object({
    branchId: z.uuid().optional(),
    roleId: z.uuid(),
    directPermissions: z.array(TenantPermissionSchema).optional(),
    directRules: z.array(DirectPermissionRuleSchema).optional(),
    isPrimary: z.boolean().optional(),
  })
  .openapi('AssignStaffBranchAccessBody');

export const BrandStaffAssignmentSchema = z.object({
  branchId: z.uuid(),
  roleId: z.uuid(),
  isPrimary: z.boolean(),
});

export const BrandStaffItemSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    staffCode: z.string().nullable(),
    hasPinConfigured: z.boolean(),
    username: z.string().nullable(),
    email: z.string().nullable(),
    phoneNumber: z.string().nullable(),
    roleId: z.uuid().nullable(),
    assignments: z.array(BrandStaffAssignmentSchema),
  })
  .openapi('BrandStaffItem');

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
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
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
            staff: z.array(BrandStaffItemSchema),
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
    400: RoleBadRequestResponse,
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
    404: RoleNotFoundResponse,
    409: RoleConflictResponse,
  },
});
