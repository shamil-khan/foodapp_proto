import { DomainError, err, ok, type Result } from '@/core/domain/result';
import {
  BRAND_PERMISSION_REGISTRY,
  type BrandOwnerPermission,
  PERMISSION_RISK_METADATA,
  type PermissionRiskMetadata,
} from '@/core/domain/shared-types';

const POS_HOST_PATTERN = /^pos-([a-z0-9-]+)\./i;

export const PAIRING_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Extracts `brandHandle` from `pos-{brandHandle}.{domain}` or `pos-{brandHandle}.localhost:5173`.
 * Returns `null` when the host is not a POS tenant subdomain.
 */
export function resolvePosHostBrandHandle(rawHostHeader?: string | null): string | null {
  if (!rawHostHeader) return null;
  const hostOnly = rawHostHeader.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? '';
  if (!hostOnly) return null;
  const match = POS_HOST_PATTERN.exec(hostOnly);
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function normalizePairingCode(rawCode: string): string {
  const clean = rawCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.length === 6) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 6)}`;
  }
  return rawCode.trim().toUpperCase();
}

export function validateStaffCode(rawCode: string): Result<string> {
  const clean = rawCode.trim();
  if (!/^[0-9]{2,12}$/.test(clean)) {
    return err(
      new DomainError(
        'INVALID_STAFF_CODE',
        'Staff code must be 2 to 12 numeric digits (e.g., 101).',
        400,
      ),
    );
  }
  return ok(clean);
}

export function validateNumericPin(rawPin: string): Result<string> {
  const clean = rawPin.trim();
  if (!/^[0-9]{4,6}$/.test(clean)) {
    return err(
      new DomainError('INVALID_PIN_FORMAT', 'Staff PIN must be 4 to 6 numeric digits.', 400),
    );
  }
  return ok(clean);
}

function ipv4ToUint32(ip: string): number | null {
  const clean = ip.trim().replace(/^::ffff:/i, '');
  const parts = clean.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^[0-9]{1,3}$/.test(part)) return null;
    const octet = Number.parseInt(part, 10);
    if (octet < 0 || octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function matchesSingleCidr(clientIp: string, cidrOrIp: string): boolean {
  const trimmed = cidrOrIp.trim();
  if (!trimmed) return false;
  const [rangeIp, prefixRaw] = trimmed.split('/');
  const clientNum = ipv4ToUint32(clientIp);
  const rangeNum = ipv4ToUint32(rangeIp ?? '');
  if (clientNum === null || rangeNum === null) {
    return clientIp.trim() === trimmed;
  }
  if (prefixRaw === undefined) {
    return clientNum === rangeNum;
  }
  const prefix = Number.parseInt(prefixRaw, 10);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  if (prefix === 0) return true;
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (clientNum & mask) === (rangeNum & mask);
}

/**
 * Evaluates optional branch IP/CIDR allowlist (`BrandBranch.allowedCidrs`).
 * When `allowedCidrs` is null/empty (default), dynamic ISP IPs are permitted.
 */
export function isIpInCidrList(
  clientIp: string | null | undefined,
  allowedCidrs: string | null,
): boolean {
  if (!allowedCidrs || allowedCidrs.trim().length === 0) {
    return true;
  }
  if (!clientIp || clientIp.trim().length === 0) {
    return false;
  }
  const entries = allowedCidrs
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  if (entries.length === 0) return true;
  return entries.some((entry) => matchesSingleCidr(clientIp, entry));
}

// Checks whether every character in a string is an ASCII decimal digit ('0'..'9') without regex
export function isAsciiDigitString(raw: string): boolean {
  if (raw.length === 0) return false;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

// Formats an integer 1..9999 into a 4-digit zero-padded station number ('0001'..'9999')
export function formatStationNumber(num: number): string {
  return String(num).padStart(4, '0');
}

// Validates a 4-digit branch station number ('0001'..'9999') deterministically without regex
export function validateFourDigitStationNumber(raw: string): Result<string> {
  const clean = raw.trim();
  if (clean.length !== 4 || !isAsciiDigitString(clean)) {
    return err(
      new DomainError(
        'INVALID_STATION_NUMBER',
        'Station number must be exactly 4 digits between 0001 and 9999.',
        400,
      ),
    );
  }
  const numeric = Number.parseInt(clean, 10);
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 9999) {
    return err(
      new DomainError(
        'INVALID_STATION_NUMBER',
        'Station number must be between 0001 and 9999.',
        400,
      ),
    );
  }
  return ok(clean);
}

// Finds the lowest unused 4-digit station number ('0001'..'9999') for a branch
export function findLowestAvailableStationNumber(activeStationNumbers: readonly string[]): string {
  const taken = new Set<string>(activeStationNumbers);
  for (let n = 1; n <= 9999; n += 1) {
    const candidate = formatStationNumber(n);
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  return '9999';
}

export interface RiskPolicyLookupEntry {
  readonly code: string;
  readonly label: string;
  readonly description: string;
  readonly requiresConsent: boolean;
  readonly requiresAuditReason: boolean;
  readonly sortOrder: number;
}

// Builds a fallback risk policy map from static metadata when DB lookup rows are omitted
export function buildDefaultRiskPolicyMap(): ReadonlyMap<string, RiskPolicyLookupEntry> {
  const map = new Map<string, RiskPolicyLookupEntry>();
  const entries = Object.values(PERMISSION_RISK_METADATA) as PermissionRiskMetadata[];
  for (const item of entries) {
    map.set(item.code, {
      code: item.code,
      label: item.label,
      description: item.description,
      requiresConsent: item.requiresConsent,
      requiresAuditReason: item.requiresAuditReason,
      sortOrder: item.sortOrder,
    });
  }
  return map;
}

// Resolves risk policy metadata for a single brand permission against live or default tiers
export function resolvePermissionRiskPolicy(
  permission: BrandOwnerPermission,
  riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>,
): RiskPolicyLookupEntry {
  const def = BRAND_PERMISSION_REGISTRY[permission];
  const map = riskPolicies ?? buildDefaultRiskPolicyMap();
  const found = map.get(def.riskLevel);
  if (found) return found;
  const fallback = PERMISSION_RISK_METADATA[def.riskLevel];
  return {
    code: fallback.code,
    label: fallback.label,
    description: fallback.description,
    requiresConsent: fallback.requiresConsent,
    requiresAuditReason: fallback.requiresAuditReason,
    sortOrder: fallback.sortOrder,
  };
}

// Returns permissions from a newly granted set that require explicit manager risk consent
export function extractConsentRequiredPermissions(
  permissions: readonly BrandOwnerPermission[],
  riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>,
): BrandOwnerPermission[] {
  return permissions.filter(
    (perm) => resolvePermissionRiskPolicy(perm, riskPolicies).requiresConsent,
  );
}

// Returns permissions from a newly granted set that require an audit reason
export function extractAuditReasonRequiredPermissions(
  permissions: readonly BrandOwnerPermission[],
  riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>,
): BrandOwnerPermission[] {
  return permissions.filter(
    (perm) => resolvePermissionRiskPolicy(perm, riskPolicies).requiresAuditReason,
  );
}
