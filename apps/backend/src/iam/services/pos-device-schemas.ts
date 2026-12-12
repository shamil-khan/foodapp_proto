import { createRoute, z } from '@hono/zod-openapi';
import {
  CountryCodeSchema,
  CurrencyCodeSchema,
  DomainErrorResponseSchema,
  SuccessFlagResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';
import { PosLoginResponseSchema } from '@/iam/services/iam-auth-schemas';
import { StaffIdParamSchema } from '@/iam/services/iam-staff-role-schemas';

const BadRequestUnionSchema = z.union([
  ValidationErrorResponseSchema,
  DomainErrorResponseSchema,
]);

const BadRequestResponse = {
  description: 'Validation or domain rule error',
  content: {
    'application/json': {
      schema: BadRequestUnionSchema,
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

export const TerminalModeSchema = z
  .enum([
    'POS',
    'KDS',
    'KIOSK',
  ])
  .openapi('TerminalMode');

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

export const RequestDevicePairingBodySchema = z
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
    terminalLabel: z.string().min(2).max(100).openapi({
      example: 'Front Counter Till 1',
    }),
    terminalMode: TerminalModeSchema.optional(),
  })
  .openapi('RequestDevicePairingBody');

export const RequestDevicePairingResponseSchema = z
  .object({
    pairingSessionId: z.uuid(),
    pairingCode: z.string(),
    brandHandle: z.string(),
    brandName: z.string(),
    branchId: z.uuid(),
    branchName: z.string(),
    maskedDestination: z.string(),
    expiresAt: z.string(),
    devOtpPreview: z.string().optional(),
  })
  .openapi('RequestDevicePairingResponse');

export const VerifyDevicePairingOtpBodySchema = z
  .object({
    pairingSessionId: z.uuid().optional(),
    pairingCode: z.string().min(6).max(10).optional(),
    otpCode: z.string().regex(/^[0-9]{6}$/, 'OTP code must be 6 digits'),
  })
  .refine((d) => Boolean(d.pairingSessionId || d.pairingCode), {
    message: 'Either pairingSessionId or pairingCode is required',
  })
  .openapi('VerifyDevicePairingOtpBody');

export const VerifyDevicePairingOtpResponseSchema = z
  .object({
    success: z.literal(true),
    deviceId: z.uuid(),
    deviceCode: z.string(),
    terminalLabel: z.string(),
    terminalMode: TerminalModeSchema,
    brandId: z.uuid(),
    brandHandle: z.string(),
    branchId: z.uuid(),
    branchName: z.string(),
    branchKey: z.string(),
  })
  .openapi('VerifyDevicePairingOtpResponse');

/** Non-production one-click terminal pairing payload for local dev & E2E suites. */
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
    terminalLabel: z.string().min(2).max(100).default('Dev Counter Terminal'),
    terminalMode: TerminalModeSchema.optional(),
  })
  .openapi('DevPairDeviceBody');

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
          schema: RequestDevicePairingBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Pairing session created and OTP dispatched',
      content: {
        'application/json': {
          schema: RequestDevicePairingResponseSchema,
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
          schema: VerifyDevicePairingOtpBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Terminal paired and device cookie issued',
      content: {
        'application/json': {
          schema: VerifyDevicePairingOtpResponseSchema,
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
          schema: VerifyDevicePairingOtpResponseSchema,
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

export const unpairCurrentPosDeviceRoute = createRoute({
  method: 'post',
  path: '/pos/device/unpair',
  tags: [
    'POS Device Gate',
  ],
  summary: 'Clear local terminal device cookie and staff shift cookie on this browser',
  responses: {
    200: {
      description: 'Local terminal unpaired',
      content: {
        'application/json': {
          schema: SuccessFlagResponseSchema,
        },
      },
    },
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
  },
});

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
            devices: z.array(z.record(z.string(), z.unknown())),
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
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
            requests: z.array(z.record(z.string(), z.unknown())),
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
