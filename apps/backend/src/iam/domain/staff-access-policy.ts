import { DomainError, err, ok, type Result } from '@/core/domain/result';
import {
  BRAND_ADMIN_ROLE_NAME,
  BRAND_OWNER_ROLE_NAME,
  BRAND_PERMISSIONS,
  type BrandOwnerPermission,
  type BrandPermission,
  type PermissionEffect,
} from '@/core/domain/shared-types';
import type {
  NormalizedDirectPermissionRule,
  StaffIdProofEntry,
  StaffIdProofInput,
} from '@/iam/domain/iam-events';
import { sanitizeBrandPermissions } from '@/iam/domain/staff-role-aggregate';
import {
  extractAuditReasonRequiredPermissions,
  extractConsentRequiredPermissions,
  type RiskPolicyLookupEntry,
} from '@/iam/domain/terminal-pairing';

const BRAND_PERM_SET = new Set<string>(BRAND_PERMISSIONS);

// Rejects rights outside the brand's currently entitled permission set.
// TODO(subscription-adr): Surface structured planCode/upgradeHint metadata once plans are modeled.
export function assertPermissionsEntitled(
  requested: readonly BrandOwnerPermission[],
  eligible: readonly BrandOwnerPermission[],
): Result<void> {
  const eligibleSet = new Set<string>(eligible);
  const disallowed = requested.filter((perm) => !eligibleSet.has(perm));
  if (disallowed.length > 0) {
    return err(
      new DomainError(
        'PERMISSION_NOT_IN_PLAN',
        `Permissions are not included in this brand's active subscription plan: ${disallowed.join(', ')}`,
        403,
      ),
    );
  }
  return ok(undefined);
}

// Trims optional string input and coerces blank strings to null
export function normalizeOptionalText(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const clean = value.trim();
  return clean.length > 0 ? clean : null;
}

// Normalizes an immutable list of up to 5 regional ID proof entries (CNIC, UK NI Number, Passport, etc.)
export function normalizeStaffIdProofs(
  proofs?: readonly StaffIdProofInput[] | null,
): readonly StaffIdProofEntry[] {
  const normalized: StaffIdProofEntry[] = [];
  for (let i = 0; i < 5; i += 1) {
    const raw = proofs?.[i];
    normalized.push({
      name: normalizeOptionalText(raw?.name),
      value: normalizeOptionalText(raw?.value),
    });
  }
  return normalized;
}

// Normalizes flat ALLOW permissions and structured ALLOW/DENY rules into deduplicated rule entries
export function normalizeDirectAccessRules(
  directPermissions?: readonly BrandPermission[],
  directRules?: readonly {
    readonly permission: BrandPermission;
    readonly effect?: PermissionEffect;
    readonly reason?: string;
    readonly validFrom?: string;
    readonly expiresAt?: string;
  }[],
): NormalizedDirectPermissionRule[] {
  const byPerm = new Map<BrandPermission, NormalizedDirectPermissionRule>();

  for (const perm of sanitizeBrandPermissions(directPermissions ?? [])) {
    byPerm.set(perm, {
      permission: perm,
      effect: 'ALLOW',
      reason: null,
      validFrom: null,
      expiresAt: null,
    });
  }

  for (const rule of directRules ?? []) {
    if (!BRAND_PERM_SET.has(rule.permission)) continue;
    byPerm.set(rule.permission, {
      permission: rule.permission,
      effect: rule.effect ?? 'ALLOW',
      reason: rule.reason?.trim() ?? null,
      validFrom: rule.validFrom ?? null,
      expiresAt: rule.expiresAt ?? null,
    });
  }

  return Array.from(byPerm.values());
}

// Enforces explicit manager consent & audit reason when direct ALLOW overrides include elevated tiers
export function assertStaffPermissionRiskPolicy(params: {
  readonly allowDirectPermissions: readonly BrandPermission[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string | null;
  readonly riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>;
}): Result<string> {
  const consentPerms = extractConsentRequiredPermissions(
    params.allowDirectPermissions,
    params.riskPolicies,
  );
  if (consentPerms.length > 0 && !params.consentAcknowledged) {
    return err(
      new DomainError(
        'RISK_CONSENT_REQUIRED',
        `Explicit manager consent is required before granting elevated permissions: ${consentPerms.join(', ')}`,
        400,
      ),
    );
  }

  const auditPerms = extractAuditReasonRequiredPermissions(
    params.allowDirectPermissions,
    params.riskPolicies,
  );
  const cleanReason = params.auditReason?.trim() ?? '';
  if (auditPerms.length > 0 && cleanReason.length <= 2) {
    return err(
      new DomainError(
        'AUDIT_REASON_REQUIRED',
        `An audit reason (minimum 3 characters) is required when granting: ${auditPerms.join(', ')}`,
        400,
      ),
    );
  }

  return ok(cleanReason);
}

// Merges sparse positional idProof updates onto the current 5-slot array, preserving unmentioned slots
export function mergeStaffIdProofs(
  current: readonly StaffIdProofEntry[],
  updates?: readonly (StaffIdProofInput | undefined)[],
): readonly StaffIdProofEntry[] {
  const base = normalizeStaffIdProofs(current);
  if (!updates || updates.length === 0) return base;

  return base.map((existing, idx) => {
    const patch = updates[idx];
    if (!patch) return existing;
    return {
      name: patch.name !== undefined ? normalizeOptionalText(patch.name) : existing.name,
      value: patch.value !== undefined ? normalizeOptionalText(patch.value) : existing.value,
    };
  });
}

// Enforces single BRAND_OWNER invariant and owner-only BRAND_ADMIN appointment/revocation
export function assertBrandOwnerRolePolicy(params: {
  readonly currentRoleName?: string | null;
  readonly targetRoleName?: string | null;
  readonly actorHasBrandOwnership?: boolean;
}): Result<void> {
  if (params.targetRoleName === BRAND_OWNER_ROLE_NAME) {
    return err(
      new DomainError(
        'OWNER_ASSIGNMENT_REQUIRES_ELEVATION',
        'Only a single Brand Owner exists per brand. Assign BRAND_ADMIN or an operational role instead.',
        403,
      ),
    );
  }
  if (
    params.currentRoleName === BRAND_OWNER_ROLE_NAME &&
    params.targetRoleName &&
    params.targetRoleName !== BRAND_OWNER_ROLE_NAME
  ) {
    return err(
      new DomainError(
        'OWNER_ROLE_PROTECTED',
        'Brand owner accounts cannot be downgraded to a non-owner role.',
        403,
      ),
    );
  }
  const involvesBrandAdmin =
    params.currentRoleName === BRAND_ADMIN_ROLE_NAME ||
    params.targetRoleName === BRAND_ADMIN_ROLE_NAME;
  if (involvesBrandAdmin && !params.actorHasBrandOwnership) {
    return err(
      new DomainError(
        'OWNER_ONLY_ACTION',
        'Only the Brand Owner can appoint, modify, or revoke Brand Admin access.',
        403,
      ),
    );
  }
  return ok(undefined);
}

// Enforces principal rank hierarchy and self-action protection on suspend, reinstate, and offboard
export function assertStaffLifecycleRankPolicy(params: {
  readonly action: 'SUSPEND' | 'REINSTATE' | 'OFFBOARD';
  readonly isSelf?: boolean;
  readonly isPlatformAdmin?: boolean;
  readonly actorHasBrandOwnership?: boolean;
  readonly targetRoleName?: string | null;
}): Result<void> {
  if (!params.isPlatformAdmin && params.isSelf) {
    if (params.action === 'SUSPEND') {
      return err(
        new DomainError(
          'SELF_SUSPENSION_FORBIDDEN',
          'You cannot suspend your own staff account.',
          403,
        ),
      );
    }
    if (params.action === 'OFFBOARD') {
      return err(
        new DomainError(
          'SELF_OFFBOARD_FORBIDDEN',
          'You cannot remove your own staff account.',
          403,
        ),
      );
    }
  }

  if (params.targetRoleName === BRAND_OWNER_ROLE_NAME && !params.isPlatformAdmin) {
    const ownerMessages: Record<'SUSPEND' | 'REINSTATE' | 'OFFBOARD', string> = {
      SUSPEND: 'Primary brand owner accounts can only be suspended by a platform administrator.',
      REINSTATE: 'Brand owner accounts can only be reinstated by a platform administrator.',
      OFFBOARD: 'Brand owner accounts cannot be removed inside the brand.',
    };
    return err(new DomainError('OWNER_ROLE_PROTECTED', ownerMessages[params.action], 403));
  }

  if (
    params.targetRoleName === BRAND_ADMIN_ROLE_NAME &&
    !params.isPlatformAdmin &&
    !params.actorHasBrandOwnership
  ) {
    const adminMessages: Record<'SUSPEND' | 'REINSTATE' | 'OFFBOARD', string> = {
      SUSPEND: 'Only the Brand Owner can suspend a Brand Admin.',
      REINSTATE: 'Only the Brand Owner can reinstate a suspended Brand Admin.',
      OFFBOARD: 'Only the Brand Owner can remove a Brand Admin.',
    };
    return err(new DomainError('OWNER_ONLY_ACTION', adminMessages[params.action], 403));
  }

  return ok(undefined);
}
