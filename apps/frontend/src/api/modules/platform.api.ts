import { queryOptions } from '@tanstack/react-query';
import type {
  AdminBillingComplianceLogsResponse,
  AdminBillingPoliciesResponse,
  AdminBrandRiskHoldsResponse,
  AdminLegalAgreementsResponse,
  BrandType,
  ListPlatformRolesResponse,
  ListPlatformStaffResponse,
  Permission,
} from '@/api/types';
import { api } from '@/lib/api-client';
import { API_ROUTES, platformAdminKeys } from '@/lib/api-routes';

// Centralized Platform Operator Governance API facade (isolated from raw endpoint strings)
export const platformAdminQueries = {
  policies: (countryCode: string) =>
    queryOptions({
      queryKey: platformAdminKeys.policies(countryCode),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.PLATFORM.POLICIES, {
          params: {
            query: {
              countryCode,
            },
          },
        });
        if (!data) throw new Error('Unable to load regional billing policies');
        return data as AdminBillingPoliciesResponse;
      },
    }),

  legalAgreements: (countryCode?: string) =>
    queryOptions({
      queryKey: platformAdminKeys.legalAgreements(countryCode),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.PLATFORM.LEGAL_AGREEMENTS, {
          params: {
            query: countryCode
              ? {
                  countryCode,
                }
              : undefined,
          },
        });
        return (data as AdminLegalAgreementsResponse | undefined)?.agreements ?? [];
      },
    }),

  riskHolds: (brandId?: string) =>
    queryOptions({
      queryKey: platformAdminKeys.riskHolds(brandId),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.PLATFORM.RISK_HOLDS, {
          params: {
            query: brandId
              ? {
                  brandId,
                }
              : undefined,
          },
        });
        return (data as AdminBrandRiskHoldsResponse | undefined)?.holds ?? [];
      },
    }),

  complianceLogs: (brandId?: string) =>
    queryOptions({
      queryKey: platformAdminKeys.complianceLogs(brandId),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.PLATFORM.COMPLIANCE_LOGS, {
          params: {
            query: brandId
              ? {
                  brandId,
                }
              : undefined,
          },
        });
        return (data as AdminBillingComplianceLogsResponse | undefined)?.logs ?? [];
      },
    }),

  roles: () =>
    queryOptions({
      queryKey: platformAdminKeys.roles(),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.PLATFORM.ROLES);
        if (!data) throw new Error('Unable to load platform staff roles');
        return data as ListPlatformRolesResponse;
      },
    }),

  staff: () =>
    queryOptions({
      queryKey: platformAdminKeys.staff(),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.PLATFORM.STAFF);
        return (data as ListPlatformStaffResponse | undefined)?.staff ?? [];
      },
    }),
};

export async function upsertPlatformBillingPlan(body: {
  readonly planId?: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly brandType: BrandType;
  readonly planCode: string;
  readonly name: string;
  readonly description?: string | null;
  readonly pricingModel: 'FLAT_SUBSCRIPTION' | 'COMMISSION_ONLY' | 'HYBRID' | 'CUSTOM_QUOTE';
  readonly monthlyBaseFee: string;
  readonly commissionRatePercent: string;
  readonly freeTurnoverShieldAmount: string;
  readonly includedModuleKeys: string[];
  readonly sortOrder?: number;
}) {
  await api.POST(API_ROUTES.PLATFORM.PLANS, {
    body,
  });
}

export async function upsertPlatformDiscountPolicy(body: {
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly name: string;
  readonly halfYearlyDiscountPercent: string;
  readonly yearlyDiscountPercent: string;
  readonly launchPromoPercent: string;
  readonly launchPromoMonths: number;
  readonly referralBonusPercent?: string;
}) {
  await api.POST(API_ROUTES.PLATFORM.DISCOUNTS, {
    body,
  });
}

export async function activateBrandCustomQuote(
  brandId: string,
  body: {
    readonly monthlyBaseFee: string;
    readonly commissionRatePercent: string;
    readonly freeTurnoverShieldAmount: string;
    readonly commitmentMonths: number;
    readonly auditReason: string;
  },
) {
  await api.POST(API_ROUTES.PLATFORM.ACTIVATE_QUOTE, {
    params: {
      path: {
        brandId,
      },
    },
    body,
  });
}

export async function issueBrandMandatoryNotice(
  brandId: string,
  body: {
    readonly noticeType: 'FEE_CHANGE' | 'DEACTIVATION';
    readonly reason: string;
  },
) {
  await api.POST(API_ROUTES.PLATFORM.ISSUE_NOTICE, {
    params: {
      path: {
        brandId,
      },
    },
    body,
  });
}

export async function publishPlatformLegalAgreement(body: {
  readonly countryCode: string;
  readonly agreementType:
    | 'MERCHANT_SERVICE_AGREEMENT'
    | 'DATA_PRIVACY_ADDENDUM'
    | 'SLA_AND_NOTICE_SCHEDULE';
  readonly version: string;
  readonly locale: string;
  readonly title: string;
  readonly summaryOfChanges?: string | null;
  readonly contentMarkdown: string;
  readonly governingLawJurisdiction: string;
  readonly disputeResolutionVenue: string;
  readonly feeChangeNoticeDays: number;
  readonly deactivationNoticeDays: number;
  readonly payoutHoldMaxDays: number;
  readonly requiresExplicitScrollToBottom?: boolean;
}) {
  await api.POST(API_ROUTES.PLATFORM.LEGAL_AGREEMENTS, {
    body,
  });
}

export async function placePlatformRiskHold(body: {
  readonly brandId: string;
  readonly caseCategory:
    | 'MALICIOUS_FRAUD'
    | 'COMPLIANCE_KYC_TAX'
    | 'PLATFORM_LOOPHOLE_ABUSE'
    | 'CHARGEBACK_SPIKE'
    | 'UNPAID_SUBSCRIPTION_ARREARS';
  readonly severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  readonly holdScope: 'PAYOUTS_ONLY' | 'NEW_ORDERS_AND_PAYOUTS' | 'FULL_BRAND_FREEZE';
  readonly title: string;
  readonly merchantVisibleReason: string;
  readonly internalInvestigationNotes?: string | null;
}) {
  await api.POST(API_ROUTES.PLATFORM.RISK_HOLDS, {
    body,
  });
}

export async function resolvePlatformRiskHold(
  holdId: string,
  body: {
    readonly nextStatus: 'RESOLVED_CLEARED' | 'ESCALATED_DEACTIVATED';
    readonly resolutionOutcome: string;
  },
) {
  await api.POST(API_ROUTES.PLATFORM.RESOLVE_RISK_HOLD, {
    params: {
      path: {
        holdId,
      },
    },
    body,
  });
}

export async function createPlatformStaffRole(body: {
  readonly name: string;
  readonly description?: string | null;
  readonly permissions: Array<Extract<Permission, `platform:${string}`>>;
}) {
  await api.POST(API_ROUTES.PLATFORM.ROLES, {
    body,
  });
}

export async function deletePlatformStaffRole(roleId: string) {
  await api.DELETE(API_ROUTES.PLATFORM.ROLE_BY_ID, {
    params: {
      path: {
        roleId,
      },
    },
  });
}

export async function assignPlatformStaffUserRole(userId: string, platformStaffRoleId: string) {
  await api.POST(API_ROUTES.PLATFORM.STAFF_ASSIGN_ROLE, {
    params: {
      path: {
        userId,
      },
    },
    body: {
      platformStaffRoleId,
    },
  });
}
