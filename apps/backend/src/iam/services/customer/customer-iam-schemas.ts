import { createRoute, z } from '@hono/zod-openapi';
import {
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
} from '@/core/services/openapi-shared';

// Shared OpenAPI error response descriptors for customer geo and preference endpoints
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

export const CustomerPreferencesSnapshotSchema = z
  .object({
    addresses: z.array(
      z.object({
        id: z.uuid(),
        label: z.string(),
        recipientName: z.string(),
        city: z.string(),
        county: z.string().nullable(),
        postcodeSector: z.string(),
        streetAddress: z.string(),
        isDefault: z.boolean(),
      }),
    ),
    savedSearches: z.array(
      z.object({
        id: z.uuid(),
        searchType: z.string(),
        queryText: z.string(),
        city: z.string().nullable(),
        county: z.string().nullable(),
        postcodeSector: z.string().nullable(),
        tag: z.string().nullable(),
        lastUsedAt: z.string(),
      }),
    ),
    favorites: z.array(
      z.object({
        id: z.uuid(),
        targetType: z.string(),
        targetId: z.uuid(),
        titleSnapshot: z.string(),
        subtitleSnapshot: z.string().nullable(),
        imageUrlSnapshot: z.string().nullable(),
        brandHandle: z.string().nullable(),
        branchId: z.uuid().nullable(),
        cityKey: z.string().nullable(),
        branchKey: z.string().nullable(),
      }),
    ),
  })
  .openapi('CustomerPreferencesSnapshot');

export const resolveIpGeoRoute = createRoute({
  method: 'get',
  path: '/geo/ip',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Resolve approximate city/county/postcode sector from IP headers with fallback',
  responses: {
    200: {
      description: 'Approximate location',
      content: {
        'application/json': {
          schema: z.object({
            city: z.string(),
            county: z.string().nullable(),
            postcodeSector: z.string(),
            countryCode: z.string(),
            country: z.string(),
            source: z.enum([
              'IP_HEADER',
              'DEFAULT_FALLBACK',
            ]),
          }),
        },
      },
    },
  },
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
          schema: CustomerPreferencesSnapshotSchema,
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

export const createCustomerAddressRoute = createRoute({
  method: 'post',
  path: '/customer/addresses',
  tags: [
    'Customer Preferences',
  ],
  summary: 'Save a delivery address for the authenticated customer',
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});
