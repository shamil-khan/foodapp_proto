import { createRoute, z } from '@hono/zod-openapi';
import { RESERVED_BRAND_HANDLES } from '@/brand/application/onboarding/brand-command-helpers';
import {
  CountryCodeSchema,
  CurrencyCodeSchema,
  DomainErrorResponseSchema,
  PaginationQuerySchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

// Shared storefront & onboarding OpenAPI schemas
export const BrandTypeSchema = z.enum([
  'SINGLE_BRANCH',
  'MULTI_BRANCH',
  'CLOUD_KITCHEN',
  'HOME_KITCHEN',
]);

export const BillingCycleSchema = z.enum([
  'MONTHLY',
  'HALF_YEARLY',
  'YEARLY',
  'CUSTOM',
]);

export const OperationalStatusSchema = z.enum([
  'OPEN',
  'BUSY_PAUSED',
  'CLOSED',
  'HOLIDAY',
]);

export const DropPointConfigSchema = z.object({
  label: z.string(),
  areaLocality: z.string().optional(),
  instructions: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

export const ProjectedBranchLocationSchema = z.object({
  isAddressRedacted: z.boolean(),
  privacyNotice: z.string().nullable(),
  postcodeSector: z.string(),
  areaLocality: z.string().nullable(),
  streetAddress: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  dropPoint: DropPointConfigSchema.nullable(),
  contactPersonName: z.string(),
  contactPersonPhone: z.string().nullable(),
  contactPersonEmail: z.string().nullable(),
  canOrderTakeawayDirectly: z.boolean(),
  takeawayWhitelistStatus: z.enum([
    'NOT_REQUIRED',
    'NONE',
    'PENDING',
    'APPROVED',
    'REJECTED',
  ]),
});

export const StorefrontBranchSchema = z
  .object({
    id: z.string(),
    brandId: z.string(),
    name: z.string(),
    branchKey: z.string(),
    city: z.string(),
    cityKey: z.string(),
    county: z.string().nullable(),
    servesOnline: z.boolean(),
    brandType: BrandTypeSchema,
    operationalStatus: OperationalStatusSchema,
    statusLockedUntil: z.string().nullable(),
    supportsDineIn: z.boolean(),
    supportsTakeaway: z.boolean(),
    supportsPlatformDelivery: z.boolean(),
    averagePrepTimeMinutes: z.number(),
    scheduleConfig: z.record(z.string(), z.unknown()),
    location: ProjectedBranchLocationSchema,
  })
  .openapi('StorefrontBranch');

export const StorefrontBrandSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    handle: z.string(),
    countryCode: CountryCodeSchema,
    currencyCode: CurrencyCodeSchema,
    logoUrl: z.string().nullable(),
    description: z.string().nullable(),
    foodHygieneRating: z.number().int().nullable(),
    branding: z
      .object({
        templateId: z.string(),
        primaryColor: z.string(),
        bannerUrl: z.string().nullable(),
        galleryImages: z.unknown(),
      })
      .nullable(),
  })
  .openapi('StorefrontBrand');

export const RequestBrandOnboardingOtpBodySchema = z
  .object({
    handle: z
      .string()
      .min(2)
      .max(63)
      .regex(/^[a-z0-9-]+$/i),
    ownerName: z.string().min(2).max(100),
    ownerEmail: z.email(),
    ownerPhone: z.string().min(6).max(30).optional(),
    countryCode: CountryCodeSchema,
    planId: z.uuid(),
    selectedGatewayCode: z.string().min(2).max(32),
    termsAcceptedVersion: z.string().min(1).max(32),
    referralPartnerCode: z.string().max(64).nullable().optional(),
  })
  .openapi('RequestBrandOnboardingOtpBody');

export const RequestBrandOnboardingOtpResponseSchema = z
  .object({
    otpRequestId: z.string(),
    maskedDestination: z.string(),
    expiresAt: z.string(),
    devOtpPreview: z.string().optional(),
  })
  .openapi('RequestBrandOnboardingOtpResponse');

export const RegisterBrandResponseSchema = z
  .object({
    brandId: z.string(),
    brandHandle: z.string(),
    brandType: BrandTypeSchema,
    countryCode: z.string(),
    currencyCode: z.string(),
    branchId: z.string(),
    branchKey: z.string(),
    cityKey: z.string(),
    ownerStaffId: z.string(),
  })
  .openapi('RegisterBrandResponse');

export const BrandStorefrontResponseSchema = z
  .discriminatedUnion('resolutionType', [
    z.object({
      resolutionType: z.literal('SINGLE_LOCATION'),
      brand: StorefrontBrandSchema,
      branch: StorefrontBranchSchema,
    }),
    z.object({
      resolutionType: z.literal('MULTI_BRANCH'),
      brand: StorefrontBrandSchema,
      cities: z.array(
        z.object({
          city: z.string(),
          cityKey: z.string(),
          branches: z.array(StorefrontBranchSchema),
        }),
      ),
    }),
  ])
  .openapi('BrandStorefrontResponse');

export const ResolvedBranchSlugResponseSchema = z
  .object({
    brand: StorefrontBrandSchema,
    branch: StorefrontBranchSchema,
  })
  .openapi('ResolvedBranchSlugResponse');

export const BrandHandleParamSchema = z.object({
  brand: z
    .string()
    .min(2)
    .max(63)
    .openapi({
      param: {
        name: 'brand',
        in: 'path',
      },
      example: 'pizza-hut',
    }),
});

export const BranchSlugParamsSchema = z.object({
  brand: z
    .string()
    .min(2)
    .max(63)
    .openapi({
      param: {
        name: 'brand',
        in: 'path',
      },
      example: 'pizza-hut',
    }),
  city: z
    .string()
    .min(2)
    .max(63)
    .openapi({
      param: {
        name: 'city',
        in: 'path',
      },
      example: 'bristol',
    }),
  branch: z
    .string()
    .min(2)
    .max(63)
    .openapi({
      param: {
        name: 'branch',
        in: 'path',
      },
      example: 'clifton',
    }),
});

export const RegisterBrandBodySchema = z
  .object({
    otpRequestId: z.uuid().optional(),
    otpCode: z.string().length(6).optional(),
    brandName: z.string().min(2).max(120),
    handle: z
      .string()
      .min(2)
      .max(63)
      .regex(/^[a-z0-9-]+$/i)
      .refine((val) => !RESERVED_BRAND_HANDLES.has(val.trim().toLowerCase()), {
        message: 'This brand handle is reserved by the platform.',
      }),
    brandType: BrandTypeSchema,
    legalEntityName: z.string().max(160).nullable().optional(),
    companyRegistrationNumber: z.string().max(64).nullable().optional(),
    countryCode: CountryCodeSchema,
    currencyCode: CurrencyCodeSchema,
    logoUrl: z.string().optional(),
    description: z.string().optional(),
    enableCustomerDiscounts: z.boolean().optional(),
    isVatRegistered: z.boolean().optional(),
    vatNumber: z.string().max(64).nullable().optional(),
    billingEmail: z.email().optional(),
    referralPartnerCode: z.string().max(64).nullable().optional(),
    selectedGatewayCode: z.string().min(2).max(32),
    payoutAccountId: z.string().max(128).nullable().optional(),
    planId: z.uuid(),
    billingCycle: BillingCycleSchema.default('MONTHLY'),
    addonModuleKeys: z.array(z.string().min(2).max(32)).optional(),
    paymentMethodToken: z.string().max(128).nullable().optional(),
    termsAcceptedVersion: z.string().min(1).max(32),
    branchName: z.string().min(2).max(120),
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
    ownerName: z.string().min(2).max(100),
    ownerEmail: z.email(),
    ownerPhone: z.string().min(7).max(30).optional(),
    ownerPassword: z.string().min(8),
  })
  .openapi('RegisterBrandBody');

export const requestBrandOnboardingOtpRoute = createRoute({
  method: 'post',
  path: '/register/request-otp',
  tags: [
    'Brands',
  ],
  summary: 'Step 1 of 2-step brand onboarding: validate selections and send 6-digit OTP',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: RequestBrandOnboardingOtpBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'OTP sent',
      content: {
        'application/json': {
          schema: RequestBrandOnboardingOtpResponseSchema,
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
      description: 'Handle already taken',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const listBrandsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: [
    'Brands',
  ],
  summary: 'List active storefront brands filtered by city, county, postcode, or search',
  request: {
    query: PaginationQuerySchema.extend({
      search: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'search',
            in: 'query',
          },
        }),
      countryCode: CountryCodeSchema.optional().openapi({
        param: {
          name: 'countryCode',
          in: 'query',
        },
      }),
      city: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'city',
            in: 'query',
          },
        }),
      county: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'county',
            in: 'query',
          },
        }),
      postcode: z
        .string()
        .optional()
        .openapi({
          param: {
            name: 'postcode',
            in: 'query',
          },
        }),
      onlineOnly: z
        .enum([
          'true',
          'false',
        ])
        .optional()
        .openapi({
          param: {
            name: 'onlineOnly',
            in: 'query',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'Active brands',
      content: {
        'application/json': {
          schema: z
            .object({
              brands: z.array(StorefrontBrandSchema),
            })
            .openapi('StorefrontBrandsListResponse'),
        },
      },
    },
  },
});

export const registerBrandRoute = createRoute({
  method: 'post',
  path: '/register',
  tags: [
    'Brands',
  ],
  summary:
    'Self-service seller registration for home kitchen, cloud kitchen, or multi-branch brand',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: RegisterBrandBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Brand and initial branch registered',
      content: {
        'application/json': {
          schema: RegisterBrandResponseSchema,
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
      description: 'Handle already taken',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const resolveBrandByHandleRoute = createRoute({
  method: 'get',
  path: '/{brand}',
  tags: [
    'Brands',
  ],
  summary: 'Resolve single-location kitchen/brand or multi-branch city tree by brand handle',
  request: {
    params: BrandHandleParamSchema,
  },
  responses: {
    200: {
      description: 'Resolved brand storefront',
      content: {
        'application/json': {
          schema: BrandStorefrontResponseSchema,
        },
      },
    },
    404: {
      description: 'Brand not found',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const resolveBranchBySlugRoute = createRoute({
  method: 'get',
  path: '/{brand}/{city}/{branch}',
  tags: [
    'Brands',
  ],
  summary: 'Resolve specific branch by brand handle, city, and branch slug',
  request: {
    params: BranchSlugParamsSchema,
  },
  responses: {
    200: {
      description: 'Resolved branch',
      content: {
        'application/json': {
          schema: ResolvedBranchSlugResponseSchema,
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
  },
});
