import { STAFF_SUSPENSION_REASON_MIN_LENGTH } from '@foodapp/db';
import { createRoute, z } from '@hono/zod-openapi';
import { SuccessFlagResponseSchema } from '@/core/services/openapi-shared';
import { BrandPermissionSchema } from '@/iam/services/auth/iam-auth-schemas';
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
    permission: BrandPermissionSchema,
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

const OptionalProofNameSchema = z.string().max(80).nullable().optional();
const OptionalProofValueSchema = z.string().max(500).nullable().optional();

export const StaffIdProofsFieldsSchema = z.object({
  idProofName1: OptionalProofNameSchema,
  idProofValue1: OptionalProofValueSchema,
  idProofName2: OptionalProofNameSchema,
  idProofValue2: OptionalProofValueSchema,
  idProofName3: OptionalProofNameSchema,
  idProofValue3: OptionalProofValueSchema,
  idProofName4: OptionalProofNameSchema,
  idProofValue4: OptionalProofValueSchema,
  idProofName5: OptionalProofNameSchema,
  idProofValue5: OptionalProofValueSchema,
});

export const StaffIdProofItemSchema = z.object({
  name: z.string().nullable(),
  value: z.string().nullable(),
});

export const CreatePosStaffBodySchema = StaffIdProofsFieldsSchema.extend({
  brandId: z.uuid().optional(),
  fullName: z.string().min(2).max(100),
  preferredName: z.string().max(60).nullable().optional(),
  username: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9._-]+$/i, 'Username must be alphanumeric with dots, underscores, or hyphens'),
  email: z.email().nullable().optional(),
  primaryPhone: z.string().max(30).nullable().optional(),
  secondaryPhone: z.string().max(30).nullable().optional(),
  whatsappNumber: z.string().max(30).nullable().optional(),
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
  primaryAddress: z.string().max(300).nullable().optional(),
  secondaryAddress: z.string().max(300).nullable().optional(),
  avatarUrl: OptionalProofValueSchema,
  designation: z.string().max(80).nullable().optional(),
}).openapi('CreatePosStaffBody');

export const UpdatePosStaffProfileBodySchema = StaffIdProofsFieldsSchema.extend({
  fullName: z.string().min(2).max(100).optional(),
  preferredName: z.string().max(60).nullable().optional(),
  email: z.email().nullable().optional(),
  primaryPhone: z.string().max(30).nullable().optional(),
  secondaryPhone: z.string().max(30).nullable().optional(),
  whatsappNumber: z.string().max(30).nullable().optional(),
  primaryAddress: z.string().max(300).nullable().optional(),
  secondaryAddress: z.string().max(300).nullable().optional(),
  avatarUrl: OptionalProofValueSchema,
  designation: z.string().max(80).nullable().optional(),
}).openapi('UpdatePosStaffProfileBody');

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
    directPermissions: z.array(BrandPermissionSchema).optional(),
    directRules: z.array(DirectPermissionRuleSchema).optional(),
    isPrimary: z.boolean().optional(),
    consentAcknowledged: z.boolean().optional(),
    auditReason: z.string().max(500).optional(),
  })
  .openapi('AssignStaffBranchAccessBody');

export const BrandStaffAssignmentSchema = z.object({
  branchId: z.uuid(),
  roleId: z.uuid(),
  isPrimary: z.boolean(),
  directRules: z.array(
    z.object({
      permission: BrandPermissionSchema,
      effect: z.enum([
        'ALLOW',
        'DENY',
      ]),
    }),
  ),
});

export const StaffProfileSummarySchema = z.object({
  fullName: z.string(),
  preferredName: z.string().nullable(),
  email: z.string().nullable(),
  primaryPhone: z.string().nullable(),
  secondaryPhone: z.string().nullable(),
  whatsappNumber: z.string().nullable(),
  primaryAddress: z.string().nullable(),
  secondaryAddress: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  designation: z.string().nullable(),
});

export const BrandStaffItemSchema = z
  .object({
    id: z.uuid(),
    staffCode: z.string().nullable(),
    hasPinConfigured: z.boolean(),
    username: z.string().nullable(),
    roleId: z.uuid().nullable(),
    isOwner: z.boolean(),
    isBrandAdmin: z.boolean(),
    isSuspended: z.boolean(),
    suspendedAt: z.string().nullable(),
    suspensionReason: z.string().nullable(),
    profile: StaffProfileSummarySchema,
    idProofs: z.array(StaffIdProofItemSchema),
    assignments: z.array(BrandStaffAssignmentSchema),
  })
  .openapi('BrandStaffItem');

export const SuspendPosStaffBodySchema = z
  .object({
    suspensionReason: z.string().min(STAFF_SUSPENSION_REASON_MIN_LENGTH).max(500),
  })
  .openapi('SuspendPosStaffBody');

export const ReinstatePosStaffBodySchema = z
  .object({
    auditReason: z.string().max(500).optional(),
  })
  .openapi('ReinstatePosStaffBody');

export const suspendPosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/staff/{staffId}/suspend',
  tags: [
    'IAM & Roles',
  ],
  summary:
    'Suspend a brand staff member (Brand Admin requires Owner; Primary Owner requires Platform Admin)',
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
          schema: SuspendPosStaffBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Staff member suspended',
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

export const offboardPosStaffRoute = createRoute({
  method: 'delete',
  path: '/pos/staff/{staffId}',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Offboard a brand staff member (frees keypad staffCode while reserving username)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: StaffIdParamSchema,
  },
  responses: {
    200: {
      description: 'Staff member deleted',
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

export const reinstatePosStaffRoute = createRoute({
  method: 'post',
  path: '/pos/staff/{staffId}/reinstate',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Reinstate a suspended brand staff member back to active status',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: StaffIdParamSchema,
    body: {
      required: false,
      content: {
        'application/json': {
          schema: ReinstatePosStaffBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Staff member reinstated',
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

export const ListStaffQuerySchema = ListRolesQuerySchema.extend({
  includeSuspended: z
    .enum([
      'true',
      'false',
    ])
    .optional()
    .openapi({
      param: {
        name: 'includeSuspended',
        in: 'query',
      },
    }),
});

export const listPosStaffRoute = createRoute({
  method: 'get',
  path: '/pos/staff',
  tags: [
    'IAM & Roles',
  ],
  summary:
    'List active (and optionally suspended) staff members, profile/ID proofs, and branch assignments',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: ListStaffQuerySchema,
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
  summary: 'Provision a new brand staff member with profile, ID proofs, and optional numeric PIN',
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

export const updatePosStaffProfileRoute = createRoute({
  method: 'patch',
  path: '/pos/staff/{staffId}',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Update staff member profile details, avatar picture, and regional ID proofs',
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
          schema: UpdatePosStaffProfileBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Staff profile updated',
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

export const uploadStaffDocumentRoute = createRoute({
  method: 'post',
  path: '/pos/staff/upload',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Upload staff profile photo or ID proof scan (JPG, PNG, WEBP, PDF up to 10 MB)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    201: {
      description: 'Staff file uploaded',
      content: {
        'application/json': {
          schema: z.object({
            url: z.string(),
            fileName: z.string(),
            mimeType: z.string(),
            sizeBytes: z.number(),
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

export const deleteStaffDocumentRoute = createRoute({
  method: 'delete',
  path: '/pos/staff/upload',
  tags: [
    'IAM & Roles',
  ],
  summary: 'Delete an uploaded staff profile photo or ID proof asset by public URL',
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
            url: z.string().min(1).max(500),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Staff file deleted',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    401: RoleUnauthorizedResponse,
    403: RoleForbiddenResponse,
  },
});
