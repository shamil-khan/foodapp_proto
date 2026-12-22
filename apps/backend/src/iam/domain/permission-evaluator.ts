import {
  CUSTOMER_PERMISSIONS,
  type Permission,
  type PermissionEffect,
  PLATFORM_ADMIN_PERMISSIONS,
  TENANT_PERMISSIONS,
} from '@foodapp/db';

// Canonical whitelist of all actor-isolated permissions across tenant, customer, and platform scopes
const ALLOWED_PERMISSION_SET = new Set<string>(
  (TENANT_PERMISSIONS as readonly string[])
    .concat(CUSTOMER_PERMISSIONS)
    .concat(PLATFORM_ADMIN_PERMISSIONS),
);

export interface DirectPermissionPolicyRule {
  readonly permission: string;
  readonly effect: PermissionEffect;
  readonly validFrom: string | Date | null;
  readonly expiresAt: string | Date | null;
}

// Verifies whether a direct ALLOW/DENY rule falls within its optional [validFrom, expiresAt) window
function isRuleActiveAt(rule: DirectPermissionPolicyRule, at: Date): boolean {
  if (rule.validFrom && new Date(rule.validFrom) > at) {
    return false;
  }
  if (rule.expiresAt && new Date(rule.expiresAt) <= at) {
    return false;
  }
  return true;
}

/**
 * Computes effective branch PBAC permissions for a POS staff member:
 *   `effective = (rolePermissions ∪ active ALLOW directRules) \ active DENY directRules`
 *
 * Invariants:
 * - Explicit `DENY` rules always take precedence over both role grants and `ALLOW` overrides.
 * - Rules outside `[validFrom, expiresAt)` at `now` are ignored.
 * - Unrecognized permission strings are stripped against `ALLOWED_PERMISSION_SET`.
 */
// Computes effective branch permissions: (Role Permissions ∪ Active Direct ALLOWs) \ Active Direct DENYs
export function evaluateEffectivePermissions(params: {
  readonly rolePermissions: readonly Permission[];
  readonly directRules: readonly DirectPermissionPolicyRule[];
  readonly now?: Date;
}): readonly Permission[] {
  const now = params.now ?? new Date();
  const effective = new Set<Permission>(
    params.rolePermissions.filter((perm): perm is Permission => ALLOWED_PERMISSION_SET.has(perm)),
  );
  const denied = new Set<Permission>();

  for (const rule of params.directRules) {
    if (!ALLOWED_PERMISSION_SET.has(rule.permission)) continue;
    if (!isRuleActiveAt(rule, now)) continue;

    const perm = rule.permission as Permission;
    if (rule.effect === 'DENY') {
      denied.add(perm);
    } else if (rule.effect === 'ALLOW') {
      effective.add(perm);
    }
  }

  for (const perm of denied) {
    effective.delete(perm);
  }

  return Array.from(effective);
}
