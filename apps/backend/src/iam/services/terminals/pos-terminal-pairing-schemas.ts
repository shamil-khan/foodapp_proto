import { createRoute, z } from '@hono/zod-openapi';
import {
  CountryCodeSchema,
  CurrencyCodeSchema,
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';
import { PosLoginResponseSchema } from '@/iam/services/auth/iam-auth-schemas';
import { StaffIdParamSchema } from '@/iam/services/staff-roles/iam-staff-schemas';

// Shared OpenAPI error response descriptors for POS device pairing and PIN endpoints
export const DeviceBadRequestResponse = {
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

export const DeviceUnauthorizedResponse = {
  description: 'Unauthorized',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const DeviceForbiddenResponse = {
  description: 'Forbidden',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const DeviceNotFoundResponse = {
  description: 'Not found',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const DeviceConflictResponse = {
  description: 'Conflict',
  content: {
    'application/json': {
      schema: DomainErrorResponseSchema,
    },
  },
} as const;

export const TerminalModeSchema = z
  .enum([
    'POS',
    'KDS',
    'KIOSK',
  ])
  .openapi('TerminalMode');

export const PosDeviceContextResponseSchema = z
  .discriminatedUnion('status', [
    z.object({
      status: z.enum([
        'UNPAIRED',
        'REVOKED',
        'SUSPENDED',
        'IP_BLOCKED',
        'TENANT_MISMATCH',
      ]),
      brandHandle: z.string().nullable(),
      reason: z.string(),
    }),
    z.object({
      status: z.literal('PAIRED'),
      deviceId: z.uuid(),
      deviceCode: z.string(),
      terminalLabel: z.string(),
      terminalMode: TerminalModeSchema,
      brandId: z.uuid(),
      brandHandle: z.string(),
      brandName: z.string(),
      countryCode: CountryCodeSchema,
      currencyCode: CurrencyCodeSchema,
      branchId: z.uuid(),
      branchName: z.string(),
      branchKey: z.string(),
      city: z.string(),
      cityKey: z.string(),
    }),
  ])
  .openapi('PosDeviceContextResponse');

export const RequestTerminalPairingBodySchema = z
  .object({
    brandHandle: z
      .string()
      .min(2)
      .max(63)
      .regex(/^[a-z0-9-]+$/i)
      .optional(),
    branchKey: z.string().min(1).max(63).optional(),
    branchId: z.uuid().optional(),
    staffIdentifier: z.string().min(1).max(120).openapi({
      example: '101',
    }),
    stationNumber: z.string().length(4).optional().openapi({
      example: '0002',
    }),
    terminalLabel: z.string().min(2).max(100).openapi({
      example: 'Front Counter Till 1',
    }),
    terminalMode: TerminalModeSchema.optional(),
    hardwareId: z.string().max(128).optional(),
    hardwarePlatform: z.string().max(32).optional(),
    deviceModel: z.string().max(120).nullable().optional(),
    assetTag: z.string().max(64).nullable().optional(),
  })
  .openapi('RequestTerminalPairingBody');

export const RequestTerminalPairingResponseSchema = z
  .object({
    pairingSessionId: z.uuid(),
    pairingCode: z.string(),
    stationNumber: z.string(),
    brandHandle: z.string(),
    brandName: z.string(),
    branchId: z.uuid(),
    branchName: z.string(),
    maskedDestination: z.string(),
    expiresAt: z.string(),
    devOtpPreview: z.string().optional(),
  })
  .openapi('RequestTerminalPairingResponse');

export const VerifyTerminalPairingOtpBodySchema = z
  .object({
    pairingSessionId: z.uuid().optional(),
    pairingCode: z.string().min(6).max(10).optional(),
    otpCode: z.string().regex(/^[0-9]{6}$/, 'OTP code must be 6 digits'),
  })
  .refine((d) => Boolean(d.pairingSessionId || d.pairingCode), {
    message: 'Either pairingSessionId or pairingCode is required',
  })
  .openapi('VerifyTerminalPairingOtpBody');

export const VerifyTerminalPairingOtpResponseSchema = z
  .object({
    success: z.literal(true),
    deviceId: z.uuid(),
    deviceCode: z.string(),
    stationNumber: z.string(),
    terminalLabel: z.string(),
    terminalMode: TerminalModeSchema,
    brandId: z.uuid(),
    brandHandle: z.string(),
    branchId: z.uuid(),
    branchName: z.string(),
    branchKey: z.string(),
  })
  .openapi('VerifyTerminalPairingOtpResponse');

export const DevPairDeviceBodySchema = z
  .object({
    brandHandle: z
      .string()
      .min(2)
      .max(63)
      .regex(/^[a-z0-9-]+$/i)
      .optional(),
    branchKey: z.string().min(1).max(63).optional(),
    branchId: z.uuid().optional(),
    staffIdentifier: z.string().min(1).max(120).default('101'),
    stationNumber: z.string().length(4).optional(),
    terminalLabel: z.string().min(2).max(100).default('Dev Counter Terminal'),
    terminalMode: TerminalModeSchema.optional(),
    hardwareId: z.string().max(128).optional(),
    hardwarePlatform: z.string().max(32).optional(),
    deviceModel: z.string().max(120).nullable().optional(),
    assetTag: z.string().max(64).nullable().optional(),
  })
  .openapi('DevPairDeviceBody');

export const StationAvailabilityResponseSchema = z
  .object({
    branchId: z.uuid(),
    nextAvailableStationNumber: z.string(),
    isRequestedAvailable: z.boolean(),
  })
  .openapi('StationAvailabilityResponse');

export const checkStationAvailabilityRoute = createRoute({
  method: 'get',
  path: '/pos/devices/station-availability',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Suggest next available 4-digit branch station number and check candidate availability',
  request: {
    query: z.object({
      brandHandle: z
        .string()
        .min(2)
        .max(63)
        .optional()
        .openapi({
          param: {
            name: 'brandHandle',
            in: 'query',
          },
        }),
      branchId: z
        .uuid()
        .optional()
        .openapi({
          param: {
            name: 'branchId',
            in: 'query',
          },
        }),
      branchKey: z
        .string()
        .min(1)
        .max(63)
        .optional()
        .openapi({
          param: {
            name: 'branchKey',
            in: 'query',
          },
        }),
      stationNumber: z
        .string()
        .max(8)
        .optional()
        .openapi({
          param: {
            name: 'stationNumber',
            in: 'query',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'Station availability status',
      content: {
        'application/json': {
          schema: StationAvailabilityResponseSchema,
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

export const PosPinLoginBodySchema = z
  .object({
    staffCode: z
      .string()
      .regex(/^[0-9]{2,12}$/, 'Staff code must be 2 to 12 numeric digits')
      .openapi({
        example: '101',
      }),
    pin: z
      .string()
      .regex(/^[0-9]{4,6}$/, 'PIN must be 4 to 6 numeric digits')
      .openapi({
        example: '1234',
      }),
  })
  .openapi('PosPinLoginBody');

export const SetStaffPinBodySchema = z
  .object({
    staffCode: z
      .string()
      .regex(/^[0-9]{2,12}$/)
      .optional(),
    pin: z.string().regex(/^[0-9]{4,6}$/),
  })
  .openapi('SetStaffPinBody');

export const getPosDeviceContextRoute = createRoute({
  method: 'get',
  path: '/pos/device/context',
  tags: [
    'POS Device Gate',
  ],
  summary:
    'Resolve POS terminal pairing state, host tenant handle, and branch context from device cookie',
  responses: {
    200: {
      description: 'Resolved terminal device gate status',
      content: {
        'application/json': {
          schema: PosDeviceContextResponseSchema,
        },
      },
    },
  },
});

export const requestDevicePairingRoute = createRoute({
  method: 'post',
  path: '/pos/device/pair/request',
  tags: [
    'POS Device Gate',
  ],
  summary:
    'Initiate terminal pairing and send 6-digit OTP to authorizing staff member with pos:devices:pair',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: RequestTerminalPairingBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Pairing session created and OTP dispatched',
      content: {
        'application/json': {
          schema: RequestTerminalPairingResponseSchema,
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

export const verifyDevicePairingOtpRoute = createRoute({
  method: 'post',
  path: '/pos/device/pair/verify',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Verify 6-digit pairing OTP and issue HttpOnly pos_device_token terminal cookie',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: VerifyTerminalPairingOtpBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Terminal paired and device cookie issued',
      content: {
        'application/json': {
          schema: VerifyTerminalPairingOtpResponseSchema,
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

export const devPairPosDeviceRoute = createRoute({
  method: 'post',
  path: '/pos/devices/dev-pair',
  tags: [
    'POS Device Gate',
  ],
  summary:
    'Non-production one-click terminal pairing shortcut for Playwright/dev evaluation (disabled in production)',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: DevPairDeviceBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Terminal paired and device cookie issued',
      content: {
        'application/json': {
          schema: VerifyTerminalPairingOtpResponseSchema,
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

export const unpairCurrentPosDeviceRoute = createRoute({
  method: 'post',
  path: '/pos/device/unpair',
  tags: [
    'POS Device Gate',
  ],
  summary:
    'Unpair the active POS terminal from this browser and clear local device and shift sessions',
  responses: {
    200: {
      description: 'Local terminal unpaired',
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

export const loginPosPinRoute = createRoute({
  method: 'post',
  path: '/pos/auth/pin-login',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Fast staff PIN login bound to the paired POS terminal brand and branch',
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: PosPinLoginBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Authenticated POS staff shift session',
      content: {
        'application/json': {
          schema: PosLoginResponseSchema,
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

export const setStaffPinRoute = createRoute({
  method: 'patch',
  path: '/pos/staff/{staffId}/pin',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Set or reset a staff member numeric code and 4-6 digit PIN',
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
          schema: SetStaffPinBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Staff PIN updated',
      content: {
        'application/json': {
          schema: z.object({
            staffId: z.uuid(),
            staffCode: z.string(),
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

export const forceUnpairPosTerminalRoute = createRoute({
  method: 'post',
  path: '/pos/device/{deviceId}/force-unpair',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Break-glass manager force-unpair of a paired POS terminal freeing its station number',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      deviceId: z.uuid().openapi({
        param: {
          name: 'deviceId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            auditReason: z.string().min(3).max(255),
            recoveryBundleSha256: z
              .string()
              .regex(/^[a-f0-9]{64}$/i)
              .optional(),
            noOfflineOrdersConfirmed: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Terminal force-unpaired',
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
