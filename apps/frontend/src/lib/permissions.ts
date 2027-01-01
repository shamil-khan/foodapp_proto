import { type ReactNode, useSyncExternalStore } from 'react';
import type { BrandOwnerPermission, Permission } from '@/api/types';
import { authStore } from '@/lib/auth-store';

// Canonical uniform 3-segment (<domain>:<resource>:<action>) brand permission constants
export const PERMISSIONS = {
  BRAND_OWNERSHIP: 'brand:ownership:hold',
  BRAND_SETTINGS_UPDATE: 'catalog:policy:update',
  BRAND_BRANCHES_CREATE: 'brand:branch:create',
  BRAND_BRANCHES_RELOCATE: 'brand:branch:relocate',
  BRAND_BRANCHES_DEACTIVATE: 'brand:branch:deactivate',
  BRAND_SUPPORT_AUTHORIZE: 'brand:support:authorize',
  BRANCH_SETTINGS_MANAGE: 'brand:branch:update',
  BRANCH_STATUS_MANAGE: 'brand:branch:update',
  BRANCH_WHITELIST_MANAGE: 'brand:pickup-whitelist:review',
  CATALOG_MENU_MANAGE: 'catalog:item:update',
  CATALOG_PRICE_UPDATE: 'catalog:price:update',
  CATALOG_PRICE_APPROVE: 'catalog:price:review',
  PRICING_POLICY_MANAGE: 'catalog:policy:update',
  DISCOUNT_PRESET_MANAGE: 'catalog:policy:update',
  ORDERS_READ: 'orders:order:read',
  ORDERS_PLACE: 'orders:order:place',
  ORDERS_SETTLE: 'orders:order:settle',
  ORDERS_DISCOUNT_APPLY: 'orders:discount:apply',
  ORDERS_COMP_WAIVE: 'orders:comp:waive',
  ORDERS_REFUND: 'orders:refund:create',
  LEDGER_READ: 'ledger:entry:read',
  LEDGER_SAVED_CARD_READ: 'ledger:saved-card:read',
  LEDGER_SAVED_CARD_MANAGE: 'ledger:saved-card:manage',
  STAFF_ROLES_READ: 'staff:role:read',
  STAFF_ROLES_MANAGE: 'staff:role:update',
  STAFF_READ: 'staff:member:read',
  STAFF_MANAGE: 'staff:member:update',
  POS_DEVICES_READ: 'pos:terminal:read',
  POS_DEVICES_PAIR: 'pos:terminal:pair',
} as const satisfies Record<string, BrandOwnerPermission>;

// Canonical uniform 3-segment platform operator permission constants
export const PLATFORM_PERMISSIONS = {
  BRAND_READ: 'platform:brand:read',
  BRAND_CREATE: 'platform:brand:create',
  BRAND_SUSPEND: 'platform:brand:status-update',
  BRAND_REACTIVATE: 'platform:brand:status-update',
  BRAND_NOTICE_ISSUE: 'platform:brand:notice-issue',
  CUSTOM_QUOTE_APPROVE: 'platform:custom-quote:approve',
  BILLING_PLAN_READ: 'platform:billing-plan:read',
  BILLING_PLAN_CREATE: 'platform:billing-plan:create',
  BILLING_PLAN_UPDATE: 'platform:billing-plan:update',
  BILLING_DISCOUNT_CREATE: 'platform:billing-discount:create',
  BILLING_DISCOUNT_UPDATE: 'platform:billing-discount:update',
  LEGAL_AGREEMENT_READ: 'platform:legal-agreement:read',
  LEGAL_AGREEMENT_CREATE: 'platform:legal-agreement:create',
  RISK_HOLD_READ: 'platform:risk-hold:read',
  RISK_HOLD_PLACE: 'platform:risk-hold:place',
  RISK_HOLD_RESOLVE: 'platform:risk-hold:resolve',
  COMPLIANCE_LOG_READ: 'platform:compliance-log:read',
  ROLE_READ: 'platform:role:read',
  ROLE_CREATE: 'platform:role:create',
  ROLE_UPDATE: 'platform:role:update',
  ROLE_DELETE: 'platform:role:delete',
  STAFF_ASSIGN_ROLE: 'platform:staff:assign-role',
  LOYALTY_GOVERNANCE: 'platform:loyalty:status-update',
} as const satisfies Record<string, Permission>;

// GoF Specification predicate evaluating whether an actor permission set satisfies an access rule
export type AccessSpec = (heldPermissions: ReadonlySet<Permission>) => boolean;

export const AccessSpecs = {
  always: (): AccessSpec => () => true,
  has:
    (permission: Permission): AccessSpec =>
    (held) =>
      held.has(permission),
  anyOf:
    (permissions: readonly Permission[]): AccessSpec =>
    (held) =>
      permissions.some((p) => held.has(p)),
  allOf:
    (permissions: readonly Permission[]): AccessSpec =>
    (held) =>
      permissions.every((p) => held.has(p)),
} as const;

export function canAccessSpec(spec: AccessSpec): boolean {
  const session = authStore.getSession();
  if (!session) return false;
  return spec(new Set(session.permissions));
}

// Declarative React guard rendering children only when the current session satisfies AccessSpec
export function RequirePermission(props: {
  readonly spec: AccessSpec;
  readonly fallback?: ReactNode;
  readonly children: ReactNode;
}) {
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const allowed = session ? props.spec(new Set(session.permissions)) : false;
  if (!allowed) {
    return props.fallback ?? null;
  }
  return props.children;
}
