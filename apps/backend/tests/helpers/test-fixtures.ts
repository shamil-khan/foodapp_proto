import * as crypto from 'node:crypto';
import {
  ANONYMOUS_ACTOR_ID,
  CUSTOMER_PERMISSIONS,
  type Permission,
  PLATFORM_ADMIN_PERMISSIONS,
  SYSTEM_ROLE_DEFINITIONS,
} from '@foodapp/db';
import type { RequestContext } from '@/container';

// Canonical seeded fixture identifiers shared across unit, integration, and smoke suites
export const SEED_IDS = {
  PLATFORM_ADMIN: '00000000-0000-4000-8000-000000000001',
  CUSTOMER_ALICE: '11111111-1111-4111-8111-111111111111',
  CUSTOMER_BOB: '11111111-1111-4111-8111-111111111112',
  ZARAS_BRAND: 'a0000000-0000-4000-8000-000000000001',
  ZARAS_BRANCH: 'b0000000-0000-4000-8000-000000000001',
  ZARAS_OWNER: 'c0000000-0000-4000-8000-000000000001',
  BITEIN_BRAND: 'a0000000-0000-4000-8000-000000000002',
  BITEIN_BRANCH: 'b0000000-0000-4000-8000-000000000002',
  BITEIN_OWNER: 'c0000000-0000-4000-8000-000000000002',
  BURGERLAB_BRAND: 'a0000000-0000-4000-8000-000000000003',
  BURGERLAB_BRANCH: 'b0000000-0000-4000-8000-000000000003',
  BURGERLAB_OWNER: 'c0000000-0000-4000-8000-000000000003',
  BURGERLAB_ITEM: 'e0000000-0000-4000-8000-000000000003',
  PIZZAIN_BRANCH: 'b0000000-0000-4000-8000-000000000004',
  PIZZAIN_ITEM: 'e0000000-0000-4000-8000-000000000004',
  DIDSBURY_BRANCH: 'b0000000-0000-4000-8000-000000000005',
  PIZZA_HUT_BRAND: 'a0000000-0000-4000-8000-000000000005',
  CLIFTON_BRANCH: 'b0000000-0000-4000-8000-000000000006',
  EDGBASTON_BRANCH: 'b0000000-0000-4000-8000-000000000007',
  TOM_STAFF: 'c0000000-0000-4000-8000-000000000007',
  MAX_STAFF: 'c0000000-0000-4000-8000-000000000008',
  PIZZA_HUT_CATEGORY: 'd0000000-0000-4000-8000-000000000005',
  MARGHERITA_ITEM: 'e0000000-0000-4000-8000-000000000006',
  SUPPORT_TICKET: '70000000-0000-4000-8000-000000000001',
  GB_HOME_STARTER_PLAN: '81000000-0000-4000-8000-000000000001',
  GB_CLOUD_PRO_PLAN: '81000000-0000-4000-8000-000000000002',
  GB_SINGLE_RESTAURANT_PLAN: '81000000-0000-4000-8000-000000000003',
  GB_MULTI_STANDARD_PLAN: '81000000-0000-4000-8000-000000000004',
  GB_MULTI_CUSTOM_QUOTE_PLAN: '81000000-0000-4000-8000-000000000005',
  PK_HOME_STARTER_PLAN: '81000000-0000-4000-8000-000000000011',
  US_SINGLE_RESTAURANT_PLAN: '81000000-0000-4000-8000-000000000021',
  GB_MSA_2026_1: '82000000-0000-4000-8000-000000000001',
  PK_MSA_2026_1: '82000000-0000-4000-8000-000000000002',
  US_MSA_2026_1: '82000000-0000-4000-8000-000000000003',
  PLATFORM_SUPER_ADMIN_ROLE: '90000000-0000-4000-8000-000000000001',
  PLATFORM_BILLING_FINANCE_ROLE: '90000000-0000-4000-8000-000000000002',
  PLATFORM_COMPLIANCE_LEGAL_ROLE: '90000000-0000-4000-8000-000000000003',
  PLATFORM_SUPPORT_OPS_ROLE: '90000000-0000-4000-8000-000000000004',
  NON_EXISTENT: '00000000-0000-4000-8000-999999999999',
} as const;

export const SEED_CREDENTIALS = {
  TOM_OWNER: {
    brandHandle: 'pizza-hut',
    identifier: 'tom',
    email: 'tom@pizza-hut.com',
    password: 'Password123!',
    branchId: SEED_IDS.CLIFTON_BRANCH,
  },
  PLATFORM_ADMIN: {
    email: 'john@example.com',
    password: 'Password123!',
  },
} as const;

// Builds a typed RequestContext without repeating boilerplate across unit & integration specs
export function buildRequestContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    requestId: overrides.requestId ?? `req-${crypto.randomUUID()}`,
    actorId: overrides.actorId ?? ANONYMOUS_ACTOR_ID,
    actorSource: overrides.actorSource ?? 'ANONYMOUS',
    brandId: overrides.brandId,
    branchId: overrides.branchId,
    roleId: overrides.roleId,
    roleName: overrides.roleName,
    permissions: overrides.permissions ?? [],
  };
}

export function buildPosStaffContext(
  overrides: Partial<RequestContext> & {
    readonly permissions?: readonly Permission[];
  } = {},
): RequestContext {
  return buildRequestContext({
    actorId: SEED_IDS.TOM_STAFF,
    actorSource: 'POS_STAFF',
    brandId: SEED_IDS.PIZZA_HUT_BRAND,
    branchId: SEED_IDS.CLIFTON_BRANCH,
    roleName: 'BRAND_OWNER',
    permissions: SYSTEM_ROLE_DEFINITIONS.BRAND_OWNER.permissions,
    ...overrides,
  });
}

export function buildCustomerContext(
  customerId: string = SEED_IDS.CUSTOMER_ALICE,
  overrides: Partial<RequestContext> = {},
): RequestContext {
  return buildRequestContext({
    actorId: customerId,
    actorSource: 'CUSTOMER',
    permissions: CUSTOMER_PERMISSIONS,
    ...overrides,
  });
}

export function buildPlatformAdminContext(
  adminId: string = SEED_IDS.PLATFORM_ADMIN,
  overrides: Partial<RequestContext> = {},
): RequestContext {
  return buildRequestContext({
    actorId: adminId,
    actorSource: 'PLATFORM_STAFF',
    permissions: PLATFORM_ADMIN_PERMISSIONS,
    ...overrides,
  });
}
