import { queryOptions } from '@tanstack/react-query';
import type {
  AddBrandCardBody,
  BrandPaymentCardListResponse,
  BrandSubscriptionResponse,
  BrandType,
  RegionalOnboardingOptionsResponse,
  RegisterBrandBody,
} from '@/api/types';
import { api } from '@/lib/api-client';
import { API_ROUTES, billingKeys } from '@/lib/api-routes';

// Centralized Onboarding & Merchant Billing API facade
export const billingQueries = {
  onboardingOptions: (countryCode: string, brandType: BrandType) =>
    queryOptions({
      queryKey: billingKeys.onboardingOptions(countryCode, brandType),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.ONBOARDING.OPTIONS, {
          params: {
            query: {
              countryCode,
              brandType,
            },
          },
        });
        if (!data) throw new Error('Unable to load regional onboarding plans');
        return data as RegionalOnboardingOptionsResponse;
      },
    }),

  subscription: () =>
    queryOptions({
      queryKey: billingKeys.subscription(),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.BILLING.SUBSCRIPTION);
        if (!data) throw new Error('Unable to load brand subscription');
        return data as BrandSubscriptionResponse;
      },
    }),

  cards: () =>
    queryOptions({
      queryKey: billingKeys.cards(),
      queryFn: async () => {
        const { data } = await api.GET(API_ROUTES.BILLING.CARDS);
        return (data as BrandPaymentCardListResponse | undefined)?.cards ?? [];
      },
    }),
};

export async function requestBrandOnboardingOtp(body: {
  readonly handle: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly countryCode: string;
  readonly planId: string;
  readonly selectedGatewayCode: string;
  readonly termsAcceptedVersion: string;
}) {
  const { data } = await api.POST(API_ROUTES.ONBOARDING.REQUEST_OTP, {
    body,
  });
  if (!data) throw new Error('Failed to send registration verification OTP');
  return data;
}

export async function registerBrandWithOtp(body: RegisterBrandBody) {
  const { data } = await api.POST(API_ROUTES.ONBOARDING.REGISTER_BRAND, {
    body,
  });
  if (!data) throw new Error('Brand registration failed');
  return data;
}

export async function addBrandPaymentCard(body: AddBrandCardBody) {
  const { data } = await api.POST(API_ROUTES.BILLING.CARDS, {
    body,
  });
  if (!data) throw new Error('Failed to save payment card');
  return data;
}

export async function setPrimaryBrandPaymentCard(cardId: string) {
  await api.PATCH(API_ROUTES.BILLING.CARD_PRIMARY, {
    params: {
      path: {
        cardId,
      },
    },
  });
}

export async function deleteBrandPaymentCard(cardId: string) {
  await api.DELETE(API_ROUTES.BILLING.CARD_BY_ID, {
    params: {
      path: {
        cardId,
      },
    },
  });
}

export async function settleMerchantAccount(brandId: string) {
  await api.POST(API_ROUTES.BILLING.SETTLE_MERCHANT, {
    params: {
      path: {
        brandId,
      },
    },
    body: {
      applyLoyaltyOffset: true,
      markPaidReference: `FPS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    },
  });
}
