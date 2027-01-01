import { z } from 'zod';
import type {
  BrandPermission,
  BrandPermissionCatalogEntry,
  PermissionRiskPolicy,
} from '@/api/types';

export type DirectOverrideState = 'INHERIT' | 'ALLOW' | 'DENY';

/**
 * Protected legal/billing principal role names excluded from routine floor role selectors.
 * Co-ownership elevation must go through the step-up GrantCoOwner flow with password re-auth.
 */
export const BRAND_OWNER_ROLE_NAME = 'BRAND_OWNER';

export const BRAND_ADMIN_ROLE_NAME = 'BRAND_ADMIN';

export function isProtectedOwnerRole(roleName: string | null | undefined): boolean {
  return Boolean(roleName && roleName.trim().toUpperCase() === BRAND_OWNER_ROLE_NAME);
}

export function isBrandAdminRole(roleName: string | null | undefined): boolean {
  return Boolean(roleName && roleName.trim().toUpperCase() === BRAND_ADMIN_ROLE_NAME);
}

export type PermissionDomainGroupKey =
  | 'BRAND_BRANCH'
  | 'CATALOG_PRICING'
  | 'POS_ORDERS'
  | 'LEDGER_TEAM';

export const DOMAIN_GROUP_LABELS: Record<PermissionDomainGroupKey, string> = {
  BRAND_BRANCH: 'Brand & Branch Operations',
  CATALOG_PRICING: 'Menu Catalog & Pricing',
  POS_ORDERS: 'POS Register & Orders',
  LEDGER_TEAM: 'Financial Ledger, Team & Terminals',
};

export const DOMAIN_GROUP_DESCRIPTIONS: Record<PermissionDomainGroupKey, string> = {
  POS_ORDERS:
    'Day-to-day counter, dine-in, takeaway, and till settlement capabilities. Controls order flow, customer billing, promotional discounts, and post-sale refunds.',
  CATALOG_PRICING:
    'Controls which dishes appear on branch menus and how item prices are edited, proposed, or approved under brand pricing guardrails.',
  BRAND_BRANCH:
    'Branch opening hours, live busy/closed switches, takeaway customer whitelists, new branch creation, and time-bound platform support access.',
  LEDGER_TEAM:
    'High-trust administrative controls over double-entry financial ledgers, staff roles, individual permission overrides, and physical POS terminal pairing.',
};

export type GuidanceTextTone = 'plain' | 'bold' | 'italic' | 'green' | 'red';

export interface GuidanceSpan {
  readonly text: string;
  readonly tone?: GuidanceTextTone;
}

export interface PermissionGuidanceDetail {
  readonly meaning: readonly GuidanceSpan[];
  readonly effect: readonly GuidanceSpan[];
}

const span = (text: string, tone?: GuidanceTextTone): GuidanceSpan =>
  tone ? { text, tone } : { text };

export const BRAND_PERMISSION_GUIDANCE: Record<BrandPermission, PermissionGuidanceDetail> = {
  'brand:branch:read': {
    meaning: [span('Lets staff view '), span('branch profiles, hours, and operational status', 'bold'), span('.')],
    effect: [span('Read-only branch visibility', 'green'), span('; cannot edit locations or settings.')],
  },
  'brand:branch:update': {
    meaning: [span('Allows editing '), span('opening hours, contacts, fulfillment toggles, and pickup privacy', 'bold'), span('.')],
    effect: [span('Controls when and how customers place '), span('dine-in, takeaway, or delivery orders', 'green'), span('.')],
  },
  'brand:branch:relocate': {
    meaning: [span('Authorizes updating '), span('branch street address, postcode sector, city, and coordinates', 'bold'), span('.')],
    effect: [span('Updates storefront discovery location and delivery coverage', 'red'), span('; logged with audit reason.')],
  },
  'brand:branch:deactivate': {
    meaning: [span('Allows '), span('permanently closing a branch', 'red'), span(' once no active orders remain.')],
    effect: [span('Removes the branch from storefront & POS shift selection', 'red'), span('; requires audit reason.')],
  },
  'brand:branch:create': {
    meaning: [span('Allows provisioning '), span('new physical branches or cloud kitchen hubs', 'green'), span(' under the brand.')],
    effect: [span('Expands brand footprint with independent menus, tills, and '), span('separate settlement ledgers', 'bold'), span('.')],
  },
  'brand:pickup-whitelist:read': {
    meaning: [span('Lets staff view '), span('home-kitchen walk-in takeaway access requests', 'bold'), span('.')],
    effect: [span('Read-only visibility', 'green'), span(' into verified customer pickup requests.')],
  },
  'brand:pickup-whitelist:review': {
    meaning: [span('Allows approving or revoking '), span('walk-in takeaway customer requests', 'bold'), span(' for home kitchens.')],
    effect: [span('Protects host privacy by controlling which customers can '), span('view pickup address details', 'italic'), span('.')],
  },
  'brand:support:authorize': {
    meaning: [span('Lets managers approve or revoke '), span('time-bound JIT support tickets', 'bold'), span(' for platform engineers.')],
    effect: [span('Temporarily grants scoped troubleshooting access', 'red'), span(' until '), span('automatic ticket expiry', 'italic'), span('.')],
  },
  'catalog:item:read': {
    meaning: [span('Lets staff view '), span('menu categories, items, modifiers, and branch overrides', 'bold'), span('.')],
    effect: [span('Read-only catalog access', 'green'), span(' across POS and KDS screens.')],
  },
  'catalog:item:create': {
    meaning: [span('Allows creating '), span('new brand-wide or branch-local dishes and categories', 'bold'), span('.')],
    effect: [span('Publishes new items to '), span('POS registers and customer storefronts', 'green'), span('.')],
  },
  'catalog:item:update': {
    meaning: [span('Lets staff update '), span('menu items, dietary tags, modifiers, and stock availability', 'bold'), span('.')],
    effect: [span('Immediately updates '), span('live storefront and POS menu availability', 'green'), span('.')],
  },
  'catalog:item:delete': {
    meaning: [span('Allows '), span('soft-deleting menu items and unused categories', 'red'), span('.')],
    effect: [span('Removes items from active POS registers and online ordering', 'red'), span('.')],
  },
  'catalog:price:update': {
    meaning: [span('Allows editing item prices directly or '), span('submitting branch price-change proposals', 'bold'), span('.')],
    effect: [span('Alters customer-facing prices', 'red'), span(' immediately or queues approval per '), span('PricingPolicy mode', 'italic'), span('.')],
  },
  'catalog:price:review': {
    meaning: [span('Grants authority to '), span('approve or reject pending branch price overrides', 'green'), span('.')],
    effect: [span('Activates proposed prices on live menus and '), span('directly impacts profit margins', 'red'), span('.')],
  },
  'catalog:policy:read': {
    meaning: [span('Lets staff inspect '), span('pricing workflow modes and floor discount/refund ceilings', 'bold'), span('.')],
    effect: [span('Read-only policy visibility', 'green'), span('.')],
  },
  'catalog:policy:update': {
    meaning: [span('Controls brand-wide or branch-level '), span('pricing modes, discount limits, and refund ceilings', 'bold'), span('.')],
    effect: [span('Defines financial guardrails', 'red'), span(' across all managers and cashiers; '), span('requires audit confirmation', 'italic'), span('.')],
  },
  'orders:order:read': {
    meaning: [span('Lets staff view '), span('active, kitchen, and completed orders', 'bold'), span(' for their branch.')],
    effect: [span('Read-only visibility', 'green'), span(' for counter and kitchen coordination.')],
  },
  'orders:order:place': {
    meaning: [span('Allows staff to ring up new '), span('takeaway and counter orders', 'bold'), span(' on the POS register.')],
    effect: [span('Sends live tickets to kitchen screens and creates '), span('open bills', 'bold'), span(' awaiting settlement.')],
  },
  'orders:dine-in:place': {
    meaning: [span('Allows staff to place '), span('dine-in table orders', 'bold'), span(' on the POS register.')],
    effect: [span('Routes dine-in tickets to KDS stations and opens table tabs', 'green'), span('.')],
  },
  'orders:order:transition': {
    meaning: [span('Lets kitchen and counter staff '), span('advance order prep & pickup statuses', 'bold'), span('.')],
    effect: [span('Updates live customer order tracking and KDS queues', 'green'), span('.')],
  },
  'orders:order:cancel': {
    meaning: [span('Allows '), span('cancelling or rejecting uncompleted orders', 'red'), span(' before fulfillment.')],
    effect: [span('Halts kitchen prep and voids open tickets', 'red'), span('; logged with reason.')],
  },
  'orders:order:settle': {
    meaning: [span('Lets cashiers capture '), span('cash, card terminal, or gateway payments', 'bold'), span(' to close bills.')],
    effect: [span('Directly updates '), span('shift till totals & cash reconciliation', 'green'), span('.')],
  },
  'orders:discount:apply': {
    meaning: [span('Permits applying '), span('floor discount presets or percentage discounts', 'bold'), span(' within policy caps.')],
    effect: [span('Reduces net bill revenue', 'red'), span(' up to the '), span('PricingPolicy threshold', 'italic'), span('.')],
  },
  'orders:comp:waive': {
    meaning: [span('Authorizes '), span('100% complimentary waive-offs', 'red'), span(' for VIP or service-recovery guests.')],
    effect: [span('Writes off full order revenue', 'red'), span('; '), span('requires manager consent and an audit reason', 'bold'), span('.')],
  },
  'orders:refund:create': {
    meaning: [span('Allows issuing '), span('full or partial post-settlement refunds', 'red'), span(' back to customers.')],
    effect: [span('Directly deducts cash or card revenue', 'red'), span(' within PricingPolicy monetary caps.')],
  },
  'ledger:entry:read': {
    meaning: [span('Grants read access to '), span('double-entry ledger lines, subscription terms, and payouts', 'bold'), span('.')],
    effect: [span('Exposes confidential revenue, tax, and settlement figures', 'red'), span('; strictly read-only.')],
  },
  'ledger:saved-card:read': {
    meaning: [span('Lets staff view '), span('saved tokenized B2B subscription cards', 'bold'), span(' for the brand.')],
    effect: [span('Displays masked last-4 card details and primary billing card status', 'green'), span('.')],
  },
  'ledger:saved-card:manage': {
    meaning: [span('Allows adding, setting primary, or removing '), span('tokenized B2B subscription cards', 'red'), span('.')],
    effect: [span('Controls which card is auto-debited for monthly subscription & add-on fees', 'red'), span('.')],
  },
  'staff:member:read': {
    meaning: [span('Lets managers view '), span('brand staff profiles, branch assignments, and PIN readiness', 'bold'), span('.')],
    effect: [span('Read-only team directory visibility', 'green'), span('.')],
  },
  'staff:member:create': {
    meaning: [span('Allows onboarding '), span('new brand staff accounts', 'bold'), span(' and assigning initial branch roles.')],
    effect: [span('Creates active POS login credentials for new team members', 'red'), span('.')],
  },
  'staff:member:update': {
    meaning: [span('Lets managers update '), span('staff profiles, branch roles, and ALLOW/DENY overrides', 'bold'), span('.')],
    effect: [span('Modifies effective POS permissions', 'red'), span(' for team members at assigned branches.')],
  },
  'staff:member:suspend': {
    meaning: [span('Allows '), span('temporarily suspending a staff account', 'red'), span(' during leave or investigation.')],
    effect: [span('Immediately blocks password login and POS keypad PIN unlock', 'red'), span('.')],
  },
  'staff:member:reinstate': {
    meaning: [span('Allows '), span('reinstating a suspended staff member', 'green'), span(' back to active shift duty.')],
    effect: [span('Restores POS login and keypad PIN access', 'green'), span('.')],
  },
  'staff:member:offboard': {
    meaning: [span('Allows '), span('permanently offboarding a staff member', 'red'), span(' from active rosters.')],
    effect: [span('Deactivates account and releases numeric keypad code for reuse', 'red'), span('.')],
  },
  'staff:pin:update': {
    meaning: [span('Lets managers set or reset '), span('numeric staff codes and 6-digit keypad PINs', 'bold'), span('.')],
    effect: [span('Controls fast keypad authentication on shared POS terminals', 'red'), span('.')],
  },
  'staff:role:read': {
    meaning: [span('Lets staff inspect '), span('predefined system roles and custom brand roles', 'bold'), span('.')],
    effect: [span('Read-only visibility into role permission matrices', 'green'), span('.')],
  },
  'staff:role:create': {
    meaning: [span('Allows creating '), span('new custom permission roles', 'bold'), span(' within the manager’s own rights.')],
    effect: [span('Defines reusable permission templates for branch staff', 'red'), span('.')],
  },
  'staff:role:update': {
    meaning: [span('Allows editing '), span('permissions on custom brand roles', 'bold'), span(' within own rights.')],
    effect: [span('Updates baseline access across '), span('every staff member assigned to that role', 'red'), span('.')],
  },
  'staff:role:delete': {
    meaning: [span('Allows '), span('archiving unused custom roles', 'red'), span('.')],
    effect: [span('Removes custom role templates no longer assigned to staff', 'red'), span('.')],
  },
  'pos:terminal:read': {
    meaning: [span('Lets staff view '), span('paired POS, KDS, and Kiosk devices and station numbers', 'bold'), span('.')],
    effect: [span('Read-only visibility into active branch hardware', 'green'), span('.')],
  },
  'pos:terminal:pair': {
    meaning: [span('Authorizes pairing '), span('new POS, KDS, or Kiosk terminals', 'bold'), span(' via 6-digit OTP.')],
    effect: [span('Binds physical devices to live branch tills', 'red'), span('.')],
  },
  'pos:terminal:unpair': {
    meaning: [span('Allows unpairing '), span('the current terminal from its branch', 'bold'), span('.')],
    effect: [span('Clears device token and frees the 4-digit station number', 'red'), span('.')],
  },
  'pos:terminal:force-unpair': {
    meaning: [span('Authorizes '), span('break-glass remote unpairing of an offline/lost terminal', 'red'), span('.')],
    effect: [span('Immediately revokes remote terminal access and frees station number', 'red'), span('; requires audit reason.')],
  },
  'pos:terminal:revoke': {
    meaning: [span('Allows '), span('immediately revoking a paired POS terminal', 'red'), span(' from the console.')],
    effect: [span('Blocks terminal API access immediately while retaining audit logs', 'red'), span('.')],
  },
  'pos:recovery:import': {
    meaning: [span('Authorizes importing '), span('encrypted offline recovery bundles', 'bold'), span(' onto a register.')],
    effect: [span('Replays signed offline transactions into branch order history', 'red'), span('.')],
  },
  'pos:recovery:rotate-key': {
    meaning: [span('Authorizes rotating '), span('per-brand offline RSA recovery keys', 'red'), span('.')],
    effect: [span('Issues new encryption key version for offline POS bundles', 'red'), span('; requires audit reason.')],
  },
};

// Checks ASCII decimal digits ('0'..'9') deterministically without regex
export function isAsciiDigits(raw: string): boolean {
  if (raw.length === 0) return false;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

// Declarative Zod schema validating 4-digit branch station numbers ('0001'..'9999') without regex
export const FourDigitStationNumberSchema = z
  .string()
  .trim()
  .length(4, 'Station number must be 4 digits (0001 to 9999).')
  .refine((val) => isAsciiDigits(val), 'Station number must contain digits only.')
  .refine((val) => {
    const num = Number.parseInt(val, 10);
    return num >= 1 && num <= 9999;
  }, 'Station number must be between 0001 and 9999.');

export function validateStationNumberInput(raw: string): {
  readonly isValid: boolean;
  readonly error: string | null;
} {
  const clean = raw.trim();
  if (clean.length === 0) {
    return {
      isValid: true,
      error: null,
    };
  }
  const parsed = FourDigitStationNumberSchema.safeParse(clean);
  if (parsed.success) {
    return {
      isValid: true,
      error: null,
    };
  }
  return {
    isValid: false,
    error: parsed.error.issues[0]?.message ?? 'Invalid 4-digit station number.',
  };
}

// Resolves effective branch permissions: (Role Permissions ∪ Direct ALLOW) \ Direct DENY
export function computeEffectivePermissions(params: {
  readonly rolePermissions: readonly BrandPermission[];
  readonly overrides: ReadonlyMap<BrandPermission, DirectOverrideState>;
}): Set<BrandPermission> {
  const effective = new Set<BrandPermission>(params.rolePermissions);
  for (const [perm, state] of params.overrides.entries()) {
    if (state === 'ALLOW') {
      effective.add(perm);
    } else if (state === 'DENY') {
      effective.delete(perm);
    }
  }
  return effective;
}

export interface CapabilityDiffResult {
  readonly addedPermissions: readonly BrandPermissionCatalogEntry[];
  readonly removedPermissions: readonly BrandPermissionCatalogEntry[];
  readonly consentRequiredEntries: readonly BrandPermissionCatalogEntry[];
  readonly auditReasonRequiredEntries: readonly BrandPermissionCatalogEntry[];
  readonly requiresConsent: boolean;
  readonly requiresAuditReason: boolean;
}

function collectDiffEntries(
  source: ReadonlySet<BrandPermission>,
  exclude: ReadonlySet<BrandPermission>,
  catalogByKey: ReadonlyMap<BrandPermission, BrandPermissionCatalogEntry>,
): BrandPermissionCatalogEntry[] {
  const entries: BrandPermissionCatalogEntry[] = [];
  for (const perm of source) {
    if (exclude.has(perm)) continue;
    const entry = catalogByKey.get(perm);
    if (entry) entries.push(entry);
  }
  return entries;
}

// Strategy evaluator computing added/removed capabilities and 4-tier risk consent obligations
export function evaluateCapabilityDiff(params: {
  readonly baselinePermissions: ReadonlySet<BrandPermission>;
  readonly nextPermissions: ReadonlySet<BrandPermission>;
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly riskPolicies: readonly PermissionRiskPolicy[];
}): CapabilityDiffResult {
  const catalogByKey = new Map<BrandPermission, BrandPermissionCatalogEntry>(
    params.catalog
      .filter((entry) => entry.key !== 'brand:ownership:hold')
      .map((entry) => [
        entry.key as BrandPermission,
        entry,
      ]),
  );
  const policyByCode = new Map<string, PermissionRiskPolicy>(
    params.riskPolicies.map((policy) => [
      policy.code,
      policy,
    ]),
  );

  const addedPermissions = collectDiffEntries(
    params.nextPermissions,
    params.baselinePermissions,
    catalogByKey,
  );
  const removedPermissions = collectDiffEntries(
    params.baselinePermissions,
    params.nextPermissions,
    catalogByKey,
  );

  const consentRequiredEntries = addedPermissions.filter(
    (entry) => policyByCode.get(entry.riskLevel)?.requiresConsent ?? entry.requiresConsent,
  );
  const auditReasonRequiredEntries = addedPermissions.filter(
    (entry) => policyByCode.get(entry.riskLevel)?.requiresAuditReason ?? entry.requiresAuditReason,
  );

  return {
    addedPermissions,
    removedPermissions,
    consentRequiredEntries,
    auditReasonRequiredEntries,
    requiresConsent: consentRequiredEntries.length > 0,
    requiresAuditReason: auditReasonRequiredEntries.length > 0,
  };
}

export function groupPermissionCatalog(
  catalog: readonly BrandPermissionCatalogEntry[],
): ReadonlyArray<{
  readonly group: PermissionDomainGroupKey;
  readonly title: string;
  readonly description: string;
  readonly items: readonly BrandPermissionCatalogEntry[];
}> {
  const order: readonly PermissionDomainGroupKey[] = [
    'POS_ORDERS',
    'CATALOG_PRICING',
    'BRAND_BRANCH',
    'LEDGER_TEAM',
  ];

  return order
    .map((group) => ({
      group,
      title: DOMAIN_GROUP_LABELS[group],
      description: DOMAIN_GROUP_DESCRIPTIONS[group],
      items: catalog.filter((item) => item.group === group),
    }))
    .filter((section) => section.items.length > 0);
}

export interface RoleSeverityPresentation {
  readonly tierLabel: string;
  readonly badgeVariant: 'destructive' | 'default' | 'secondary' | 'outline';
  readonly unselectedBorderClass: string;
  readonly rankScore: number;
}

// Derives industry-standard authority rank & visual severity cues from a role's permissions
export function resolveRoleSeverityPresentation(
  role: {
    readonly name: string;
    readonly permissions: readonly string[];
  },
  catalog: readonly BrandPermissionCatalogEntry[],
): RoleSeverityPresentation {
  const normalizedName = role.name.trim().toUpperCase();
  const permCount = role.permissions.length;

  if (normalizedName === BRAND_OWNER_ROLE_NAME) {
    return {
      tierLabel: 'Brand Owner',
      badgeVariant: 'destructive',
      unselectedBorderClass: 'border-amber-500/45',
      rankScore: 10000 + permCount,
    };
  }

  if (normalizedName === BRAND_ADMIN_ROLE_NAME) {
    return {
      tierLabel: 'Executive',
      badgeVariant: 'destructive',
      unselectedBorderClass: 'border-rose-500/35',
      rankScore: 9000 + permCount,
    };
  }

  const riskByPerm = new Map<string, string>(
    catalog.map((c) => [
      c.key,
      c.riskLevel,
    ]),
  );
  const hasAdministrative = role.permissions.some(
    (perm) => riskByPerm.get(perm) === 'ADMINISTRATIVE',
  );
  if (hasAdministrative) {
    return {
      tierLabel: 'Administrative',
      badgeVariant: 'destructive',
      unselectedBorderClass: 'border-rose-500/35',
      rankScore: 7000 + permCount,
    };
  }

  const hasFinancial = role.permissions.some((perm) => riskByPerm.get(perm) === 'FINANCIAL');
  if (hasFinancial) {
    return {
      tierLabel: 'Financial',
      badgeVariant: 'default',
      unselectedBorderClass: 'border-amber-500/35',
      rankScore: 5000 + permCount,
    };
  }

  const hasOperational = role.permissions.some((perm) => riskByPerm.get(perm) === 'OPERATIONAL');
  if (hasOperational) {
    return {
      tierLabel: 'Operational',
      badgeVariant: 'secondary',
      unselectedBorderClass: 'border-border',
      rankScore: 3000 + permCount,
    };
  }

  return {
    tierLabel: 'Standard',
    badgeVariant: 'outline',
    unselectedBorderClass: 'border-border',
    rankScore: 1000 + permCount,
  };
}

// Orders operational roles from highest authority (BRAND_ADMIN first) to least privilege
export function sortRolesByAuthority<
  T extends {
    readonly name: string;
    readonly permissions: readonly string[];
  },
>(roles: readonly T[], catalog: readonly BrandPermissionCatalogEntry[]): T[] {
  return [
    ...roles,
  ].sort((a, b) => {
    const scoreA = resolveRoleSeverityPresentation(a, catalog).rankScore;
    const scoreB = resolveRoleSeverityPresentation(b, catalog).rankScore;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.name.localeCompare(b.name);
  });
}
