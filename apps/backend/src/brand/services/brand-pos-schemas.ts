import { createRoute, z } from '@hono/zod-openapi';
import {
  BrandTypeSchema,
  OperationalStatusSchema,
} from '@/brand/services/brand-storefront-schemas';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

// OpenAPI schemas and route descriptors for POS branch creation, status, settings, and whitelist
export const BranchIdParamSchema = z.object({
  branchId: z.uuid().openapi({
    param: {
      name: 'branchId',
      in: 'path',
    },
  }),
});

export const CatalogSelectionModeSchema = z.enum([
  'OPT_OUT_DEFAULT',
  'OPT_IN_ONLY',
]);

export const BrandBranchSummarySchema = z
  .object({
    id: z.string(),
    brandId: z.string(),
    name: z.string(),
    branchKey: z.string(),
    city: z.string(),
    cityKey: z.string(),
    county: z.string().nullable(),
    servesOnline: z.boolean(),
    postcodeSector: z.string(),
    brandType: BrandTypeSchema,
    streetAddress: z.string(),
    operationalStatus: OperationalStatusSchema,
    statusLockedUntil: z.string().nullable(),
    supportsDineIn: z.boolean(),
    supportsTakeaway: z.boolean(),
    supportsPlatformDelivery: z.boolean(),
    homePickupPrivacyMode: z.enum([
      'ORDER_ACCEPTANCE',
      'WHITELIST',
    ]),
    catalogSelectionMode: CatalogSelectionModeSchema,
  })
  .openapi('BrandBranchSummary');

export const CreateBrandBranchResponseSchema = z
  .object({
    branchId: z.string(),
    cityKey: z.string(),
    branchKey: z.string(),
  })
  .openapi('CreateBrandBranchResponse');

export const UpdateBranchStatusResponseSchema = z
  .object({
    operationalStatus: OperationalStatusSchema,
    statusLockedUntil: z.string().nullable(),
  })
  .openapi('UpdateBranchStatusResponse');

export const CreateBranchBodySchema = z
  .object({
    brandId: z.uuid().optional(),
    name: z.string().min(2).max(120),
    branchKey: z.string().min(2).max(63).optional(),
    city: z.string().min(2).max(80),
    county: z.string().min(2).max(80).optional(),
    servesOnline: z.boolean().optional(),
    postcodeSector: z.string().min(2).max(20),
    streetAddress: z.string().min(4).max(255),
    areaLocality: z.string().optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
    contactPersonName: z.string().min(2).max(100),
    contactPersonPhone: z.string().min(5).max(30),
    contactPersonEmail: z.email().optional(),
    supportsDineIn: z.boolean().optional(),
    supportsTakeaway: z.boolean().optional(),
    supportsPlatformDelivery: z.boolean().optional(),
    catalogSelectionMode: CatalogSelectionModeSchema.optional(),
  })
  .openapi('CreateBranchBody');

export const UpdateBranchStatusBodySchema = z.object({
  operationalStatus: OperationalStatusSchema,
  reason: z.string().max(255).optional(),
});

export const UpdateBranchSettingsBodySchema = z.object({
  county: z.string().min(2).max(80).nullable().optional(),
  servesOnline: z.boolean().optional(),
  supportsDineIn: z.boolean().optional(),
  supportsTakeaway: z.boolean().optional(),
  supportsPlatformDelivery: z.boolean().optional(),
  homePickupPrivacyMode: z
    .enum([
      'ORDER_ACCEPTANCE',
      'WHITELIST',
    ])
    .optional(),
  dropPointConfig: z
    .object({
      label: z.string().min(2),
      areaLocality: z.string().optional(),
      instructions: z.string().optional(),
      latitude: z.number().optional(),
      longitude: z.number().optional(),
    })
    .nullable()
    .optional(),
  catalogSelectionMode: CatalogSelectionModeSchema.optional(),
  scheduleConfig: z.record(z.string(), z.unknown()).optional(),
  contactPersonName: z.string().optional(),
  contactPersonPhone: z.string().optional(),
  contactPersonEmail: z.email().nullable().optional(),
});

export const ReviewWhitelistBodySchema = z.object({
  customerUserId: z.uuid(),
  decision: z.enum([
    'APPROVED',
    'REJECTED',
  ]),
});

const PosBranchBadRequest = {
  description: 'Validation or domain rule error',
  content: {
    'application/json': {
      schema: z.union([
        ValidationErrorResponseSchema,
        DomainErrorResponseSchema,
      ]),
    },
  },
} as const;

const PosBranchUnauthorized = {
  description: 'Unauthorized',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const PosBranchForbidden = {
  description: 'Forbidden',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const PosBranchNotFound = {
  description: 'Branch not found',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

const PosBranchConflict = {
  description: 'Conflict',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const listBrandBranchesRoute = createRoute({
  method: 'get',
  path: '/branches',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'List all active branches for the active brand',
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
      description: 'Brand branches',
      content: {
        'application/json': {
          schema: z
            .object({
              branches: z.array(BrandBranchSummarySchema),
            })
            .openapi('BrandBranchesListResponse'),
        },
      },
    },
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
  },
});

export const createBrandBranchRoute = createRoute({
  method: 'post',
  path: '/branches',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Create a new branch under the active brand',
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
          schema: CreateBranchBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Branch created',
      content: {
        'application/json': {
          schema: CreateBrandBranchResponseSchema,
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const updateBranchStatusRoute = createRoute({
  method: 'patch',
  path: '/branches/{branchId}/status',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Update branch daily status (BUSY_PAUSED locks changes for 1 hour)',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpdateBranchStatusBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Status updated',
      content: {
        'application/json': {
          schema: UpdateBranchStatusResponseSchema,
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const updateBranchSettingsRoute = createRoute({
  method: 'patch',
  path: '/branches/{branchId}/settings',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Update branch fulfillment flags, schedule, drop point, privacy mode, or menu mode',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: UpdateBranchSettingsBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Settings updated',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const RelocateBranchBodySchema = z.object({
  city: z.string().min(2).max(80),
  county: z.string().min(2).max(80).nullable().optional(),
  postcodeSector: z.string().min(2).max(20),
  streetAddress: z.string().min(4).max(255),
  areaLocality: z.string().nullable().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  auditReason: z.string().min(3).max(240),
});

export const DeactivateBranchBodySchema = z.object({
  auditReason: z.string().min(3).max(240),
});

export const relocateBranchRoute = createRoute({
  method: 'patch',
  path: '/branches/{branchId}/relocate',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Relocate branch physical address, postcode sector, city, and coordinates',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: RelocateBranchBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Branch relocated',
      content: {
        'application/json': {
          schema: z.object({
            branchId: z.string(),
          }),
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const deactivateBranchRoute = createRoute({
  method: 'post',
  path: '/branches/{branchId}/deactivate',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Permanently deactivate a branch when no unsettled active orders remain',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: DeactivateBranchBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Branch deactivated',
      content: {
        'application/json': {
          schema: z.object({
            branchId: z.string(),
          }),
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const reviewWhitelistRoute = createRoute({
  method: 'post',
  path: '/branches/{branchId}/whitelist',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Approve or reject a customer for home-kitchen walk-in takeaway',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: BranchIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: ReviewWhitelistBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Whitelist decision saved',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const BrandRecoveryKeyResponseSchema = z
  .object({
    brandId: z.string(),
    recoveryPublicKey: z.string(),
    recoveryKeyVersion: z.number(),
  })
  .openapi('BrandRecoveryKeyResponse');

export const getBrandRecoveryKeyRoute = createRoute({
  method: 'get',
  path: '/recovery-key',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Fetch brand public recovery key for encrypting offline POS orders',
  security: [
    {
      bearerAuth: [],
    },
  ],
  responses: {
    200: {
      description: 'Brand recovery public key',
      content: {
        'application/json': {
          schema: BrandRecoveryKeyResponseSchema,
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const rotateBrandRecoveryKeyRoute = createRoute({
  method: 'post',
  path: '/recovery-key/rotate',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Rotate per-brand offline recovery RSA keypair',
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
            auditReason: z.string().min(3).max(255),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Rotated brand recovery keypair',
      content: {
        'application/json': {
          schema: BrandRecoveryKeyResponseSchema,
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});

export const updateBrandSettingsRoute = createRoute({
  method: 'patch',
  path: '/settings',
  tags: [
    'POS Brands & Branches',
  ],
  summary: 'Update brand-level settings such as customer floor discount opt-in',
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
            enableCustomerDiscounts: z.boolean(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Brand settings updated',
      content: {
        'application/json': {
          schema: z.object({
            success: z.literal(true),
          }),
        },
      },
    },
    400: PosBranchBadRequest,
    401: PosBranchUnauthorized,
    403: PosBranchForbidden,
    404: PosBranchNotFound,
    409: PosBranchConflict,
  },
});
