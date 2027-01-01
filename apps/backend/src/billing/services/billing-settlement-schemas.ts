import { createRoute, z } from '@hono/zod-openapi';
import {
  CountryCodeSchema,
  DomainErrorResponseSchema,
  ValidationErrorResponseSchema,
} from '@/core/services/openapi-shared';

const BadRequestUnionSchema = z.union([
  ValidationErrorResponseSchema,
  DomainErrorResponseSchema,
]);

export const LedgerJournalLineSchema = z
  .object({
    id: z.string(),
    orderId: z.string().nullable(),
    accountCode: z.string(),
    entryType: z.enum([
      'DEBIT',
      'CREDIT',
    ]),
    amount: z.string(),
    description: z.string(),
    createdAt: z.string(),
  })
  .openapi('LedgerJournalLine');

export const MerchantSettlementSummarySchema = z
  .object({
    id: z.string(),
    grossOnlinePayable: z.string(),
    cashCommissionReceivable: z.string(),
    loyaltyFeeOffset: z.string(),
    netPayout: z.string(),
    status: z.string(),
    payoutReference: z.string().nullable(),
  })
  .openapi('MerchantSettlementSummary');

export const BrandBillingSummarySchema = z
  .object({
    brandId: z.string(),
    currencyCode: z.string(),
    unsettledOnlinePayable: z.string(),
    unsettledCashReceivable: z.string(),
    recentJournalLines: z.array(LedgerJournalLineSchema),
    settlements: z.array(MerchantSettlementSummarySchema),
  })
  .openapi('BrandBillingSummary');

export const OnboardingPlanOptionSchema = z
  .object({
    id: z.string(),
    countryCode: z.string(),
    currencyCode: z.string(),
    brandType: z.enum([
      'SINGLE_BRANCH',
      'MULTI_BRANCH',
      'CLOUD_KITCHEN',
      'HOME_KITCHEN',
    ]),
    planCode: z.string(),
    name: z.string(),
    description: z.string().nullable(),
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
    sortOrder: z.number(),
  })
  .openapi('OnboardingPlanOption');

export const OnboardingAddonOptionSchema = z
  .object({
    id: z.string(),
    moduleKey: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    monthlyFee: z.string(),
    perOrderFee: z.string(),
  })
  .openapi('OnboardingAddonOption');

export const OnboardingDiscountPolicySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    halfYearlyDiscountPercent: z.string(),
    yearlyDiscountPercent: z.string(),
    launchPromoPercent: z.string(),
    launchPromoMonths: z.number(),
    referralBonusPercent: z.string(),
  })
  .openapi('OnboardingDiscountPolicy');

export const OnboardingGatewayOptionSchema = z
  .object({
    id: z.string(),
    gatewayCode: z.string(),
    displayName: z.string(),
    supportedMethods: z.array(z.string()),
    supportsAutoDebit: z.boolean(),
    supportsPayouts: z.boolean(),
    isDefaultForRegion: z.boolean(),
  })
  .openapi('OnboardingGatewayOption');

export const OnboardingLegalAgreementSchema = z
  .object({
    id: z.string(),
    agreementType: z.string(),
    version: z.string(),
    locale: z.string(),
    title: z.string(),
    summaryOfChanges: z.string().nullable(),
    contentMarkdown: z.string(),
    contentSha256: z.string(),
    governingLawJurisdiction: z.string(),
    disputeResolutionVenue: z.string(),
    feeChangeNoticeDays: z.number(),
    deactivationNoticeDays: z.number(),
    payoutHoldMaxDays: z.number(),
    requiresExplicitScrollToBottom: z.boolean(),
  })
  .openapi('OnboardingLegalAgreement');

export const RegionalOnboardingOptionsResponseSchema = z
  .object({
    countryCode: z.string(),
    currencyCode: z.string(),
    plans: z.array(OnboardingPlanOptionSchema),
    addons: z.array(OnboardingAddonOptionSchema),
    discountPolicy: OnboardingDiscountPolicySchema.nullable(),
    gateways: z.array(OnboardingGatewayOptionSchema),
    legalAgreement: OnboardingLegalAgreementSchema.nullable(),
  })
  .openapi('RegionalOnboardingOptionsResponse');

export const getRegionalOnboardingOptionsRoute = createRoute({
  method: 'get',
  path: '/onboarding-options',
  tags: [
    'Billing & Accounting',
  ],
  summary:
    'Fetch regional plans, add-ons, Best-Discount-Wins policy, gateways, and active legal agreement',
  request: {
    query: z.object({
      countryCode: CountryCodeSchema.default('GB').openapi({
        param: {
          name: 'countryCode',
          in: 'query',
        },
      }),
      brandType: z
        .enum([
          'SINGLE_BRANCH',
          'MULTI_BRANCH',
          'CLOUD_KITCHEN',
          'HOME_KITCHEN',
        ])
        .optional()
        .openapi({
          param: {
            name: 'brandType',
            in: 'query',
          },
        }),
    }),
  },
  responses: {
    200: {
      description: 'Regional onboarding commercial and legal options',
      content: {
        'application/json': {
          schema: RegionalOnboardingOptionsResponseSchema,
        },
      },
    },
  },
});

export const getMerchantBillingRoute = createRoute({
  method: 'get',
  path: '/merchant',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Get double-entry ledger balances, journal lines, and B2B settlements',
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
      description: 'Brand billing summary',
      content: {
        'application/json': {
          schema: BrandBillingSummarySchema,
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const refundOrderRoute = createRoute({
  method: 'post',
  path: '/refunds',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Issue full or partial refund via gateway and post reversing journal lines',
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
            orderId: z.uuid(),
            amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
            reason: z.string().min(3).max(255),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Refund recorded',
      content: {
        'application/json': {
          schema: z
            .object({
              refundReference: z.string(),
            })
            .openapi('RefundOrderResponse'),
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const settleMerchantRoute = createRoute({
  method: 'post',
  path: '/merchants/{brandId}/settle',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Net online payable against cash/COD commission receivable and B2B loyalty offsets',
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
            applyLoyaltyOffset: z.boolean().optional(),
            markPaidReference: z.string().max(100).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'B2B merchant settlement created',
      content: {
        'application/json': {
          schema: z
            .object({
              settlementId: z.string(),
              netPayout: z.string(),
            })
            .openapi('SettleMerchantResponse'),
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const BrandSubscriptionDetailsSchema = z
  .object({
    id: z.string(),
    brandId: z.string(),
    planId: z.string(),
    planCode: z.string(),
    countryCode: z.string(),
    currencyCode: z.string(),
    brandType: z.string(),
    billingCycle: z.string(),
    lockedMonthlyBaseFee: z.string(),
    lockedCommissionRatePercent: z.string(),
    lockedFreeTurnoverShieldAmount: z.string(),
    settledTurnoverUsed: z.string(),
    lockedDiscountPercent: z.string(),
    promoEndsAt: z.string().nullable(),
    commitmentEndsAt: z.string(),
    subscriptionStatus: z.string(),
    noticeEffectiveAt: z.string().nullable(),
    addons: z.array(
      z.object({
        id: z.string(),
        moduleKey: z.string(),
        lockedMonthlyFee: z.string(),
        lockedPerOrderFee: z.string(),
      }),
    ),
  })
  .openapi('BrandSubscriptionDetails');

export const SavedBrandCardSchema = z
  .object({
    id: z.string(),
    brandId: z.string(),
    gatewayCode: z.string(),
    cardBrand: z.string(),
    last4: z.string(),
    expiryMonth: z.number(),
    expiryYear: z.number(),
    holderName: z.string(),
    billingPostcode: z.string().nullable(),
    billingCountryCode: z.string(),
    isPrimary: z.boolean(),
    status: z.string(),
  })
  .openapi('SavedBrandCard');

export const getBrandSubscriptionRoute = createRoute({
  method: 'get',
  path: '/subscription',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Get active brand subscription terms, free turnover shield progress, and add-ons',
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
      description: 'Brand subscription details',
      content: {
        'application/json': {
          schema: BrandSubscriptionDetailsSchema,
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const listBrandCardsRoute = createRoute({
  method: 'get',
  path: '/cards',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'List saved tokenized B2B subscription cards for the brand',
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
      description: 'Saved cards',
      content: {
        'application/json': {
          schema: z.object({
            cards: z.array(SavedBrandCardSchema),
          }),
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const addBrandCardRoute = createRoute({
  method: 'post',
  path: '/cards',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Save a tokenized B2B subscription payment card',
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
            brandId: z.uuid().optional(),
            gatewayCode: z.string().min(2).max(32).optional(),
            paymentMethodToken: z.string().min(4).max(128),
            cardBrand: z.string().min(2).max(32),
            last4: z.string().regex(/^[0-9]{4}$/),
            expiryMonth: z.number().int().min(1).max(12),
            expiryYear: z.number().int().min(2025).max(2060),
            holderName: z.string().min(2).max(120),
            billingPostcode: z.string().max(20).nullable().optional(),
            setAsPrimary: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Card saved',
      content: {
        'application/json': {
          schema: z.object({
            cardId: z.string(),
          }),
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const setPrimaryBrandCardRoute = createRoute({
  method: 'patch',
  path: '/cards/{cardId}/primary',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Set a saved B2B payment card as primary',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      cardId: z.uuid().openapi({
        param: {
          name: 'cardId',
          in: 'path',
        },
      }),
    }),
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
      description: 'Primary card updated',
      content: {
        'application/json': {
          schema: z.object({
            success: z.literal(true),
          }),
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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

export const deleteBrandCardRoute = createRoute({
  method: 'delete',
  path: '/cards/{cardId}',
  tags: [
    'Billing & Accounting',
  ],
  summary: 'Soft-delete a saved B2B subscription card',
  security: [
    {
      bearerAuth: [],
    },
  ],
  request: {
    params: z.object({
      cardId: z.uuid().openapi({
        param: {
          name: 'cardId',
          in: 'path',
        },
      }),
    }),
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
      description: 'Card deleted',
      content: {
        'application/json': {
          schema: z.object({
            success: z.literal(true),
          }),
        },
      },
    },
    400: {
      description: 'Validation or domain error',
      content: {
        'application/json': {
          schema: BadRequestUnionSchema,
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
