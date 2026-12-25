import { type ReactNode, useSyncExternalStore } from 'react';
import type { BrandOwnerPermission, Permission } from '@/api/types';
import { authStore } from '@/lib/auth-store';

// Canonical tenant permission key constants for zero raw string literals in UI
export const PERMISSIONS = {
  BRAND_OWNERSHIP: 'brand:ownership',
  BRAND_BRANCHES_CREATE: 'brand:branches:create',
  BRAND_SUPPORT_AUTHORIZE: 'brand:support:authorize',
  BRANCH_SETTINGS_MANAGE: 'branch:settings:manage',
  BRANCH_STATUS_MANAGE: 'branch:status:manage',
  BRANCH_WHITELIST_MANAGE: 'branch:whitelist:manage',
  CATALOG_MENU_MANAGE: 'catalog:menu:manage',
  CATALOG_PRICE_UPDATE: 'catalog:price:update',
  CATALOG_PRICE_APPROVE: 'catalog:price:approve',
  PRICING_POLICY_MANAGE: 'pricing:policy:manage',
  ORDERS_READ: 'orders:read',
  ORDERS_PLACE: 'orders:place',
  ORDERS_SETTLE: 'orders:settle',
  ORDERS_DISCOUNT_APPLY: 'orders:discount:apply',
  ORDERS_COMP_WAIVE: 'orders:comp:waive',
  ORDERS_REFUND: 'orders:refund',
  LEDGER_READ: 'ledger:read',
  STAFF_ROLES_MANAGE: 'staff:roles:manage',
  STAFF_MANAGE: 'staff:manage',
  POS_DEVICES_PAIR: 'pos:devices:pair',
} as const satisfies Record<string, BrandOwnerPermission>;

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
