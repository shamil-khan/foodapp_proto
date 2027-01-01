import { OpenAPIHono } from '@hono/zod-openapi';
import {
  addBrandCardRoute,
  deleteBrandCardRoute,
  getBrandSubscriptionRoute,
  getMerchantBillingRoute,
  getRegionalOnboardingOptionsRoute,
  listBrandCardsRoute,
  refundOrderRoute,
  setPrimaryBrandCardRoute,
  settleMerchantRoute,
} from '@/billing/services/billing-settlement-schemas';
import {
  activateCustomQuoteRoute,
  issueMandatoryNoticeRoute,
  listAdminBillingPoliciesRoute,
  listBillingComplianceLogsRoute,
  listBrandRiskHoldsRoute,
  listRegionalLegalAgreementsRoute,
  placeBrandRiskHoldRoute,
  publishRegionalLegalAgreementRoute,
  resolveBrandRiskHoldRoute,
  upsertRegionalDiscountRoute,
  upsertRegionalPlanRoute,
} from '@/billing/services/billing-subscription-schemas';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';

export const billingRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

billingRoutes.openapi(getRegionalOnboardingOptionsRoute, (c) =>
  c.var.di.get('billingSettlementController').getRegionalOnboardingOptions(c, c.req.valid('query')),
);

billingRoutes.use('/merchant', guard(AuthPolicy.permission('ledger:entry:read')));
billingRoutes.openapi(getMerchantBillingRoute, (c) =>
  c.var.di.get('billingSettlementController').getMerchantBilling(c, c.req.valid('query')),
);

billingRoutes.use('/subscription', guard(AuthPolicy.permission('ledger:entry:read')));
billingRoutes.openapi(getBrandSubscriptionRoute, (c) =>
  c.var.di.get('billingSettlementController').getBrandSubscription(c, c.req.valid('query')),
);

billingRoutes.get('/cards', guard(AuthPolicy.permission('ledger:saved-card:read')));
billingRoutes.post('/cards', guard(AuthPolicy.permission('ledger:saved-card:manage')));
billingRoutes.patch(
  '/cards/:cardId/primary',
  guard(AuthPolicy.permission('ledger:saved-card:manage')),
);
billingRoutes.delete('/cards/:cardId', guard(AuthPolicy.permission('ledger:saved-card:manage')));

billingRoutes.openapi(listBrandCardsRoute, (c) =>
  c.var.di.get('billingSettlementController').listBrandCards(c, c.req.valid('query')),
);
billingRoutes.openapi(addBrandCardRoute, (c) =>
  c.var.di.get('billingSettlementController').addBrandCard(c, c.req.valid('json')),
);
billingRoutes.openapi(setPrimaryBrandCardRoute, (c) =>
  c.var.di
    .get('billingSettlementController')
    .setPrimaryBrandCard(c, c.req.valid('param'), c.req.valid('query')),
);
billingRoutes.openapi(deleteBrandCardRoute, (c) =>
  c.var.di
    .get('billingSettlementController')
    .deleteBrandCard(c, c.req.valid('param'), c.req.valid('query')),
);

billingRoutes.use('/refunds', guard(AuthPolicy.permission('orders:refund:create')));
billingRoutes.openapi(refundOrderRoute, (c) =>
  c.var.di.get('billingSettlementController').refundOrder(c, c.req.valid('json')),
);

billingRoutes.use(
  '/merchants/:brandId/settle',
  guard(
    AuthPolicy.brandOrElevatedPermission('platform:support:billing-settle', 'ledger:entry:read'),
  ),
);
billingRoutes.openapi(settleMerchantRoute, (c) =>
  c.var.di
    .get('billingSettlementController')
    .settleMerchant(c, c.req.valid('param'), c.req.valid('json')),
);

billingRoutes.get('/admin/policies', guard(AuthPolicy.permission('platform:billing-plan:read')));
billingRoutes.openapi(listAdminBillingPoliciesRoute, (c) =>
  c.var.di.get('billingSubscriptionController').listAdminPolicies(c, c.req.valid('query')),
);

billingRoutes.post(
  '/admin/plans',
  guard(AuthPolicy.anyPermission('platform:billing-plan:create', 'platform:billing-plan:update')),
);
billingRoutes.openapi(upsertRegionalPlanRoute, (c) =>
  c.var.di.get('billingSubscriptionController').upsertRegionalPlan(c, c.req.valid('json')),
);

billingRoutes.post(
  '/admin/discounts',
  guard(
    AuthPolicy.anyPermission(
      'platform:billing-discount:create',
      'platform:billing-discount:update',
    ),
  ),
);
billingRoutes.openapi(upsertRegionalDiscountRoute, (c) =>
  c.var.di.get('billingSubscriptionController').upsertRegionalDiscount(c, c.req.valid('json')),
);

billingRoutes.post(
  '/admin/subscriptions/:brandId/activate-quote',
  guard(AuthPolicy.permission('platform:custom-quote:approve')),
);
billingRoutes.openapi(activateCustomQuoteRoute, (c) =>
  c.var.di
    .get('billingSubscriptionController')
    .activateCustomQuote(c, c.req.valid('param'), c.req.valid('json')),
);

billingRoutes.post(
  '/admin/subscriptions/:brandId/issue-notice',
  guard(AuthPolicy.permission('platform:brand:notice-issue')),
);
billingRoutes.openapi(issueMandatoryNoticeRoute, (c) =>
  c.var.di
    .get('billingSubscriptionController')
    .issueMandatoryNotice(c, c.req.valid('param'), c.req.valid('json')),
);

billingRoutes.get(
  '/admin/legal-agreements',
  guard(AuthPolicy.permission('platform:legal-agreement:read')),
);
billingRoutes.post(
  '/admin/legal-agreements',
  guard(AuthPolicy.permission('platform:legal-agreement:create')),
);
billingRoutes.openapi(listRegionalLegalAgreementsRoute, (c) =>
  c.var.di.get('billingSubscriptionController').listLegalAgreements(c, c.req.valid('query')),
);
billingRoutes.openapi(publishRegionalLegalAgreementRoute, (c) =>
  c.var.di
    .get('billingSubscriptionController')
    .publishRegionalLegalAgreement(c, c.req.valid('json')),
);

billingRoutes.get('/admin/risk-holds', guard(AuthPolicy.permission('platform:risk-hold:read')));
billingRoutes.post('/admin/risk-holds', guard(AuthPolicy.permission('platform:risk-hold:place')));
billingRoutes.openapi(listBrandRiskHoldsRoute, (c) =>
  c.var.di.get('billingSubscriptionController').listBrandRiskHolds(c, c.req.valid('query')),
);
billingRoutes.openapi(placeBrandRiskHoldRoute, (c) =>
  c.var.di.get('billingSubscriptionController').placeBrandRiskHold(c, c.req.valid('json')),
);

billingRoutes.get(
  '/admin/compliance-logs',
  guard(AuthPolicy.permission('platform:compliance-log:read')),
);
billingRoutes.openapi(listBillingComplianceLogsRoute, (c) =>
  c.var.di.get('billingSubscriptionController').listComplianceLogs(c, c.req.valid('query')),
);

billingRoutes.use(
  '/admin/risk-holds/:holdId/resolve',
  guard(AuthPolicy.permission('platform:risk-hold:resolve')),
);
billingRoutes.openapi(resolveBrandRiskHoldRoute, (c) =>
  c.var.di
    .get('billingSubscriptionController')
    .resolveBrandRiskHold(c, c.req.valid('param'), c.req.valid('json')),
);
