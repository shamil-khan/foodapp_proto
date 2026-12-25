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

export const BRAND_PERMISSION_GUIDANCE: Record<BrandPermission, PermissionGuidanceDetail> = {
  'orders:read': {
    meaning: [
      {
        text: 'Lets staff view ',
      },
      {
        text: 'active, kitchen, and completed orders',
        tone: 'bold',
      },
      {
        text: ' for their assigned branch.',
      },
    ],
    effect: [
      {
        text: 'Read-only visibility',
        tone: 'green',
      },
      {
        text: ' for counter and kitchen coordination; ',
      },
      {
        text: 'cannot alter bills or cash',
        tone: 'italic',
      },
      {
        text: '.',
      },
    ],
  },
  'orders:place': {
    meaning: [
      {
        text: 'Allows staff to ring up new ',
      },
      {
        text: 'dine-in and takeaway orders',
        tone: 'bold',
      },
      {
        text: ' on the POS register.',
      },
    ],
    effect: [
      {
        text: 'Sends live tickets to kitchen screens and creates ',
      },
      {
        text: 'open unpaid bills',
        tone: 'bold',
      },
      {
        text: ' awaiting settlement.',
      },
    ],
  },
  'orders:settle': {
    meaning: [
      {
        text: 'Lets cashiers capture ',
      },
      {
        text: 'cash, card terminal, or gateway payments',
        tone: 'bold',
      },
      {
        text: ' to close open bills.',
      },
    ],
    effect: [
      {
        text: 'Directly updates ',
      },
      {
        text: 'shift till totals & cash reconciliation',
        tone: 'green',
      },
      {
        text: '; every settlement is recorded in branch sales.',
      },
    ],
  },
  'orders:discount:apply': {
    meaning: [
      {
        text: 'Permits applying ',
      },
      {
        text: 'percentage or event discounts',
        tone: 'bold',
      },
      {
        text: ' within configured branch policy caps.',
      },
    ],
    effect: [
      {
        text: 'Reduces net bill revenue',
        tone: 'red',
      },
      {
        text: ' up to the ',
      },
      {
        text: 'PricingPolicy threshold',
        tone: 'italic',
      },
      {
        text: '; itemized on customer receipts.',
      },
    ],
  },
  'orders:comp:waive': {
    meaning: [
      {
        text: 'Authorizes ',
      },
      {
        text: '100% complimentary waive-offs',
        tone: 'red',
      },
      {
        text: ' for VIP, promotional, or service-recovery guests.',
      },
    ],
    effect: [
      {
        text: 'Writes off full order revenue',
        tone: 'red',
      },
      {
        text: ' as a promotional loss; ',
      },
      {
        text: 'requires manager consent and an audit reason',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
  },
  'orders:refund': {
    meaning: [
      {
        text: 'Allows issuing ',
      },
      {
        text: 'full or partial post-settlement refunds',
        tone: 'red',
      },
      {
        text: ' back to customers.',
      },
    ],
    effect: [
      {
        text: 'Directly deducts cash or card revenue',
        tone: 'red',
      },
      {
        text: ' within PricingPolicy monetary caps; ',
      },
      {
        text: 'logged in the financial audit trail',
        tone: 'italic',
      },
      {
        text: '.',
      },
    ],
  },
  'catalog:menu:manage': {
    meaning: [
      {
        text: 'Lets staff create or update ',
      },
      {
        text: 'menu items, dietary tags, and stock availability',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Immediately updates ',
      },
      {
        text: 'live storefront and POS menu availability',
        tone: 'green',
      },
      {
        text: ' for this branch.',
      },
    ],
  },
  'catalog:price:update': {
    meaning: [
      {
        text: 'Allows editing item prices directly or ',
      },
      {
        text: 'submitting branch price-change proposals',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Alters customer-facing menu prices',
        tone: 'red',
      },
      {
        text: ' immediately or queues an approval request depending on ',
      },
      {
        text: 'PricingPolicy mode',
        tone: 'italic',
      },
      {
        text: '.',
      },
    ],
  },
  'catalog:price:approve': {
    meaning: [
      {
        text: 'Grants authority to ',
      },
      {
        text: 'approve or reject pending branch price overrides',
        tone: 'green',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Activates proposed price changes on live menus and ',
      },
      {
        text: 'directly impacts branch profit margins',
        tone: 'red',
      },
      {
        text: '.',
      },
    ],
  },
  'pricing:policy:manage': {
    meaning: [
      {
        text: 'Controls brand-wide or branch-level ',
      },
      {
        text: 'pricing modes, discount limits, and refund ceilings',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Defines the financial guardrails',
        tone: 'red',
      },
      {
        text: ' that constrain all branch managers and cashiers; ',
      },
      {
        text: 'requires audit confirmation',
        tone: 'italic',
      },
      {
        text: '.',
      },
    ],
  },
  'brand:branches:create': {
    meaning: [
      {
        text: 'Allows provisioning ',
      },
      {
        text: 'new physical branches or cloud kitchen hubs',
        tone: 'green',
      },
      {
        text: ' under the brand.',
      },
    ],
    effect: [
      {
        text: 'Expands brand footprint with independent menus, tills, and ',
      },
      {
        text: 'separate settlement ledgers',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
  },
  'brand:support:authorize': {
    meaning: [
      {
        text: 'Lets managers approve or revoke ',
      },
      {
        text: 'time-bound JIT support tickets',
        tone: 'bold',
      },
      {
        text: ' for platform engineers.',
      },
    ],
    effect: [
      {
        text: 'Temporarily grants scoped troubleshooting access',
        tone: 'red',
      },
      {
        text: ' to external platform staff until ',
      },
      {
        text: 'automatic ticket expiry',
        tone: 'italic',
      },
      {
        text: '.',
      },
    ],
  },
  'branch:settings:manage': {
    meaning: [
      {
        text: 'Allows editing ',
      },
      {
        text: 'opening hours, contact numbers, fulfillment toggles, and pickup privacy',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Controls when and how customers can place ',
      },
      {
        text: 'dine-in, takeaway, or delivery orders',
        tone: 'green',
      },
      {
        text: '.',
      },
    ],
  },
  'branch:status:manage': {
    meaning: [
      {
        text: 'Lets staff switch live branch status between ',
      },
      {
        text: 'Open, Busy Paused, Closed, and Holiday',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Immediately pauses or resumes incoming orders',
        tone: 'green',
      },
      {
        text: ' during peak kitchen load or emergencies.',
      },
    ],
  },
  'branch:whitelist:manage': {
    meaning: [
      {
        text: 'Allows approving or revoking ',
      },
      {
        text: 'walk-in takeaway customer requests',
        tone: 'bold',
      },
      {
        text: ' for home-kitchen branches.',
      },
    ],
    effect: [
      {
        text: 'Protects host privacy by controlling which verified customers can ',
      },
      {
        text: 'view pickup address details',
        tone: 'italic',
      },
      {
        text: '.',
      },
    ],
  },
  'ledger:read': {
    meaning: [
      {
        text: 'Grants read access to ',
      },
      {
        text: 'double-entry settlement records, platform fees, and payouts',
        tone: 'bold',
      },
      {
        text: '.',
      },
    ],
    effect: [
      {
        text: 'Exposes confidential branch revenue, tax, and net settlement figures',
        tone: 'red',
      },
      {
        text: '; strictly read-only.',
      },
    ],
  },
  'staff:roles:manage': {
    meaning: [
      {
        text: 'Allows creating, editing, and archiving ',
      },
      {
        text: 'custom permission roles',
        tone: 'bold',
      },
      {
        text: ' within the manager’s own rights.',
      },
    ],
    effect: [
      {
        text: 'Updates baseline access across ',
      },
      {
        text: 'every staff member assigned to that role',
        tone: 'red',
      },
      {
        text: '; cannot escalate beyond own role.',
      },
    ],
  },
  'staff:manage': {
    meaning: [
      {
        text: 'Lets managers onboard staff, assign branch roles, and grant ',
      },
      {
        text: 'Allow',
        tone: 'green',
      },
      {
        text: ' or ',
      },
      {
        text: 'Deny',
        tone: 'red',
      },
      {
        text: ' overrides.',
      },
    ],
    effect: [
      {
        text: 'Controls who can sign into POS registers and ',
      },
      {
        text: 'delegate sensitive capabilities',
        tone: 'red',
      },
      {
        text: ' at this branch.',
      },
    ],
  },
  'pos:devices:pair': {
    meaning: [
      {
        text: 'Authorizes pairing ',
      },
      {
        text: 'POS, KDS, or Kiosk hardware terminals',
        tone: 'bold',
      },
      {
        text: ', revoking devices, and requesting hardware.',
      },
    ],
    effect: [
      {
        text: 'Determines which physical devices are trusted to ',
      },
      {
        text: 'authenticate against live branch tills',
        tone: 'red',
      },
      {
        text: '.',
      },
    ],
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
      .filter((entry) => entry.key !== 'brand:ownership')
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
