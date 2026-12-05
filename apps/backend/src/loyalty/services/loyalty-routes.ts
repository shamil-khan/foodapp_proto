import { OpenAPIHono } from '@hono/zod-openapi';
import type { AppEnv } from '@/container';
import { AuthPolicy, guard } from '@/core/services/auth-guards';
import { openApiValidationHook } from '@/core/services/openapi-shared';
import {
  auditLoyaltyEntryRoute,
  getMyLoyaltyWalletRoute,
  updateLoyaltyGovernanceRoute,
} from '@/loyalty/services/loyalty-schemas';

export const loyaltyRoutes = new OpenAPIHono<AppEnv>({
  defaultHook: openApiValidationHook,
});

loyaltyRoutes.use('/me', guard(AuthPolicy.permission('loyalty:read')));
loyaltyRoutes.openapi(getMyLoyaltyWalletRoute, (c) =>
  c.var.di.get('loyaltyController').getMyWallet(c, c.req.valid('query')),
);

loyaltyRoutes.patch(
  '/governance',
  guard(
    AuthPolicy.tenantOrElevatedPermission(
      'platform:support:loyalty-governance',
      'pricing:policy:manage',
    ),
  ),
);

loyaltyRoutes.openapi(updateLoyaltyGovernanceRoute, (c) =>
  c.var.di.get('loyaltyController').updateGovernance(c, c.req.valid('json')),
);

loyaltyRoutes.post(
  '/entries/:entryId/audit',
  guard(AuthPolicy.permission('platform:loyalty:audit')),
);
loyaltyRoutes.openapi(auditLoyaltyEntryRoute, (c) =>
  c.var.di.get('loyaltyController').auditEntry(c, c.req.valid('param'), c.req.valid('json')),
);
