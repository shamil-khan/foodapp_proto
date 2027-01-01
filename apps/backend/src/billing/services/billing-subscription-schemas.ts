import { createRoute, z } from '@hono/zod-openapi';
import { CountryCodeSchema, DomainErrorResponseSchema } from '@/core/services/openapi-shared';

export const upsertRegionalPlanRoute = createRoute({
  method: 'post',
  path: '/admin/plans',
  tags: [
    'Platform Admin',
  ],
  summary: 'Create or update a regional billing plan policy',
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
            planId: z.uuid().optional(),
            countryCode: CountryCodeSchema,
            currencyCode: z.string().length(3),
            brandType: z.enum([
              'SINGLE_BRANCH',
              'MULTI_BRANCH',
              'CLOUD_KITCHEN',
              'HOME_KITCHEN',
            ]),
            planCode: z.string().min(2).max(64),
            name: z.string().min(2).max(120),
            description: z.string().max(500).nullable().optional(),
            pricingModel: z.enum([
              'FLAT_SUBSCRIPTION',
              'COMMISSION_ONLY',
              'HYBRID',
              'CUSTOM_QUOTE',
            ]),
            monthlyBaseFee: z.string(),
            commissionRatePercent: z.string(),
            freeTurnoverShieldAmount: z.string(),
            includedModuleKeys: z.array(z.string()),
            sortOrder: z.number().int().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Billing plan policy saved',
      content: {
        'application/json': {
          schema: z.object({
            planId: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const upsertRegionalDiscountRoute = createRoute({
  method: 'post',
  path: '/admin/discounts',
  tags: [
    'Platform Admin',
  ],
  summary: 'Create or update a regional Best-Discount-Wins launch promo & cycle discount policy',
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
            countryCode: CountryCodeSchema,
            currencyCode: z.string().length(3),
            name: z.string().min(2).max(120),
            halfYearlyDiscountPercent: z.string(),
            yearlyDiscountPercent: z.string(),
            launchPromoPercent: z.string(),
            launchPromoMonths: z.number().int().min(0).max(36),
            referralBonusPercent: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Discount policy saved',
      content: {
        'application/json': {
          schema: z.object({
            discountPolicyId: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const activateCustomQuoteRoute = createRoute({
  method: 'post',
  path: '/admin/subscriptions/{brandId}/activate-quote',
  tags: [
    'Platform Admin',
  ],
  summary: 'Approve bespoke enterprise rates and transition PENDING_CUSTOM_QUOTE to ACTIVE',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      brandId: z.uuid().openapi({
        param: {
          name: 'brandId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            monthlyBaseFee: z.string(),
            commissionRatePercent: z.string(),
            freeTurnoverShieldAmount: z.string(),
            commitmentMonths: z.number().int().min(1).max(60),
            auditReason: z.string().min(3).max(500),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Custom quote activated',
      content: {
        'application/json': {
          schema: z.object({
            subscriptionId: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const issueMandatoryNoticeRoute = createRoute({
  method: 'post',
  path: '/admin/subscriptions/{brandId}/issue-notice',
  tags: [
    'Platform Admin',
  ],
  summary: 'Issue statutory advance fee-change or deactivation notice',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      brandId: z.uuid().openapi({
        param: {
          name: 'brandId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            noticeType: z.enum([
              'FEE_CHANGE',
              'DEACTIVATION',
            ]),
            reason: z.string().min(5).max(500),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Mandatory notice issued',
      content: {
        'application/json': {
          schema: z.object({
            noticeEffectiveAt: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Commitment lock active',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const publishRegionalLegalAgreementRoute = createRoute({
  method: 'post',
  path: '/admin/legal-agreements',
  tags: [
    'Platform Admin',
  ],
  summary: 'Publish versioned regional legal agreement with SHA-256 content hash',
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
            countryCode: CountryCodeSchema,
            agreementType: z.enum([
              'MERCHANT_SERVICE_AGREEMENT',
              'DATA_PRIVACY_ADDENDUM',
              'SLA_AND_NOTICE_SCHEDULE',
            ]),
            version: z.string().min(1).max(32),
            locale: z.string().min(2).max(16),
            title: z.string().min(3).max(200),
            summaryOfChanges: z.string().max(500).nullable().optional(),
            contentMarkdown: z.string().min(10),
            governingLawJurisdiction: z.string().min(2).max(120),
            disputeResolutionVenue: z.string().min(2).max(200),
            feeChangeNoticeDays: z.number().int().min(1).max(365),
            deactivationNoticeDays: z.number().int().min(1).max(365),
            payoutHoldMaxDays: z.number().int().min(1).max(180),
            requiresExplicitScrollToBottom: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Legal agreement published',
      content: {
        'application/json': {
          schema: z.object({
            agreementId: z.string(),
            contentSha256: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const placeBrandRiskHoldRoute = createRoute({
  method: 'post',
  path: '/admin/risk-holds',
  tags: [
    'Platform Admin',
  ],
  summary: 'Place a multi-incident brand risk hold (loophole abuse vs malicious fraud)',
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
            brandId: z.uuid(),
            caseCategory: z.enum([
              'MALICIOUS_FRAUD',
              'COMPLIANCE_KYC_TAX',
              'PLATFORM_LOOPHOLE_ABUSE',
              'CHARGEBACK_SPIKE',
              'UNPAID_SUBSCRIPTION_ARREARS',
            ]),
            severity: z.enum([
              'LOW',
              'MEDIUM',
              'HIGH',
              'CRITICAL',
            ]),
            holdScope: z.enum([
              'PAYOUTS_ONLY',
              'NEW_ORDERS_AND_PAYOUTS',
              'FULL_BRAND_FREEZE',
            ]),
            title: z.string().min(3).max(200),
            merchantVisibleReason: z.string().min(5).max(500),
            internalInvestigationNotes: z.string().max(2000).nullable().optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Risk hold placed',
      content: {
        'application/json': {
          schema: z.object({
            holdId: z.string(),
            caseReference: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});

export const resolveBrandRiskHoldRoute = createRoute({
  method: 'post',
  path: '/admin/risk-holds/{holdId}/resolve',
  tags: [
    'Platform Admin',
  ],
  summary: 'Resolve or escalate a brand risk hold case',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      holdId: z.uuid().openapi({
        param: {
          name: 'holdId',
          in: 'path',
        },
      }),
    }),
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.object({
            nextStatus: z.enum([
              'RESOLVED_CLEARED',
              'ESCALATED_DEACTIVATED',
            ]),
            resolutionOutcome: z.string().min(3).max(500),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Risk hold resolved',
      content: {
        'application/json': {
          schema: z.object({
            holdId: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Bad request or domain rule error',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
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
      description: 'Conflict',
      content: {
        'application/json': {
          schema: DomainErrorResponseSchema,
        },
      },
    },
  },
});
