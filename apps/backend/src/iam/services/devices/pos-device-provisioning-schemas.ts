import { createRoute, z } from '@hono/zod-openapi';
import { SuccessFlagResponseSchema } from '@/core/services/openapi-shared';
import {
  DeviceBadRequestResponse,
  DeviceConflictResponse,
  DeviceForbiddenResponse,
  DeviceNotFoundResponse,
  DeviceUnauthorizedResponse,
  TerminalModeSchema,
} from '@/iam/services/devices/pos-device-pairing-schemas';

// Path and body schemas for paired terminal listing, revocation, and hardware provisioning
export const DeviceIdParamSchema = z.object({
  deviceId: z.uuid().openapi({
    param: {
      name: 'deviceId',
      in: 'path',
    },
  }),
});

export const ProvisioningRequestIdParamSchema = z.object({
  requestId: z.uuid().openapi({
    param: {
      name: 'requestId',
      in: 'path',
    },
  }),
});

export const CreateDeviceProvisioningRequestBodySchema = z
  .object({
    brandId: z.uuid().optional(),
    branchId: z.uuid(),
    quantity: z.number().int().min(1).max(25).default(1),
    terminalMode: TerminalModeSchema.default('POS'),
    hardwareNotes: z.string().max(500).nullable().optional(),
    shippingAddress: z.string().min(5).max(500),
  })
  .openapi('CreateDeviceProvisioningRequestBody');

export const FulfillDeviceProvisioningBodySchema = z
  .object({
    labelPrefix: z.string().min(2).max(100).optional(),
  })
  .openapi('FulfillDeviceProvisioningBody');

export const PosDeviceSummarySchema = z
  .object({
    id: z.uuid(),
    brandId: z.uuid(),
    branchId: z.uuid(),
    deviceCode: z.string(),
    stationNumber: z.string(),
    terminalLabel: z.string(),
    terminalMode: TerminalModeSchema,
    status: z.enum([
      'PRE_PROVISIONED',
      'ACTIVE',
      'REVOKED',
    ]),
    pairedByStaffId: z.uuid().nullable(),
    hardwarePlatform: z.string(),
    deviceModel: z.string().nullable(),
    pairedIpAddress: z.string().nullable(),
    assetTag: z.string().nullable(),
    pairedAt: z.string(),
    lastSeenAt: z.string().nullable(),
    revokedAt: z.string().nullable(),
    revokedBy: z.uuid().nullable(),
    activeStaff: z
      .object({
        staffId: z.uuid(),
        fullName: z.string(),
        roleName: z.string(),
        staffCode: z.string().nullable(),
        signedInAt: z.string(),
      })
      .nullable(),
  })
  .openapi('PosDeviceSummary');

export const DeviceProvisioningRequestSchema = z
  .object({
    id: z.uuid(),
    brandId: z.uuid(),
    branchId: z.uuid(),
    requestedByStaffId: z.uuid(),
    quantity: z.number().int(),
    terminalMode: TerminalModeSchema,
    hardwareNotes: z.string().nullable(),
    shippingAddress: z.string(),
    status: z.enum([
      'REQUESTED',
      'PRE_PROVISIONED',
      'SHIPPED',
      'ACTIVATED',
      'CANCELLED',
    ]),
    fulfilledByPlatformUserId: z.uuid().nullable(),
    createdAt: z.string(),
  })
  .openapi('DeviceProvisioningRequest');

export const FulfillDeviceProvisioningResponseSchema = z
  .object({
    requestId: z.uuid(),
    brandHandle: z.string(),
    branchId: z.uuid(),
    branchName: z.string(),
    devices: z.array(
      z.object({
        deviceId: z.uuid(),
        deviceCode: z.string(),
        stationNumber: z.string(),
        rawDeviceToken: z.string(),
        terminalLabel: z.string(),
        terminalMode: TerminalModeSchema,
      }),
    ),
  })
  .openapi('FulfillDeviceProvisioningResponse');

export const listBranchDevicesRoute = createRoute({
  method: 'get',
  path: '/pos/devices',
  tags: [
    'POS Device Gate',
  ],
  summary: 'List paired POS terminals for the active branch or brand',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    query: z.object({
      branchId: z
        .uuid()
        .optional()
        .openapi({
          param: {
            name: 'branchId',
            in: 'query',
          },
        }),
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
      description: 'Paired POS devices',
      content: {
        'application/json': {
          schema: z.object({
            devices: z.array(PosDeviceSummarySchema),
          }),
        },
      },
    },
    400: DeviceBadRequestResponse,
    401: DeviceUnauthorizedResponse,
    403: DeviceForbiddenResponse,
    404: DeviceNotFoundResponse,
    409: DeviceConflictResponse,
  },
});

export const revokePosDeviceRoute = createRoute({
  method: 'post',
  path: '/pos/devices/{deviceId}/revoke',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Immediately revoke a paired POS terminal',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: DeviceIdParamSchema,
  },
  responses: {
    200: {
      description: 'POS terminal revoked',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
    400: DeviceBadRequestResponse,
    401: DeviceUnauthorizedResponse,
    403: DeviceForbiddenResponse,
    404: DeviceNotFoundResponse,
    409: DeviceConflictResponse,
  },
});

export const createDeviceProvisioningRequestRoute = createRoute({
  method: 'post',
  path: '/pos/device-provisioning-requests',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Request pre-configured POS terminal hardware/credentials from platform operations',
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
          schema: CreateDeviceProvisioningRequestBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Provisioning request submitted',
      content: {
        'application/json': {
          schema: z.object({
            requestId: z.uuid(),
            status: z.string(),
          }),
        },
      },
    },
    400: DeviceBadRequestResponse,
    401: DeviceUnauthorizedResponse,
    403: DeviceForbiddenResponse,
    404: DeviceNotFoundResponse,
    409: DeviceConflictResponse,
  },
});

export const listDeviceProvisioningRequestsRoute = createRoute({
  method: 'get',
  path: '/pos/device-provisioning-requests',
  tags: [
    'POS Device Gate',
  ],
  summary: 'List device provisioning requests for active brand (or all brands for platform admins)',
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
      description: 'Provisioning requests list',
      content: {
        'application/json': {
          schema: z.object({
            requests: z.array(DeviceProvisioningRequestSchema),
          }),
        },
      },
    },
    400: DeviceBadRequestResponse,
    401: DeviceUnauthorizedResponse,
    403: DeviceForbiddenResponse,
    404: DeviceNotFoundResponse,
    409: DeviceConflictResponse,
  },
});

export const fulfillDeviceProvisioningRequestRoute = createRoute({
  method: 'post',
  path: '/admin/device-provisioning-requests/{requestId}/fulfill',
  tags: [
    'Platform Admin',
  ],
  summary:
    'Platform admin fulfills a brand device provisioning request and generates terminal tokens',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: ProvisioningRequestIdParamSchema,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: FulfillDeviceProvisioningBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Terminals pre-provisioned',
      content: {
        'application/json': {
          schema: FulfillDeviceProvisioningResponseSchema,
        },
      },
    },
    400: DeviceBadRequestResponse,
    401: DeviceUnauthorizedResponse,
    403: DeviceForbiddenResponse,
    404: DeviceNotFoundResponse,
    409: DeviceConflictResponse,
  },
});
