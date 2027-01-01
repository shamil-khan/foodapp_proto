import type { BrandType, FeatureModuleKey } from './domain-enums.ts';
import { type BuiltinPermissionRiskLevel, PERMISSION_RISK_METADATA } from './permission-risk.ts';

// UI & RBAC grouping categories for brand-scoped permissions
export type PermissionDomainGroup =
  | 'BRAND_BRANCH'
  | 'CATALOG_PRICING'
  | 'POS_ORDERS'
  | 'LEDGER_TEAM';

// Metadata describing a single brand permission
export interface PermissionDefinition {
  readonly group: PermissionDomainGroup;
  readonly moduleKey: FeatureModuleKey;
  readonly label: string;
  readonly description: string;
  readonly riskLevel: BuiltinPermissionRiskLevel;
  readonly isOwnerOnly?: boolean;
}

// Active v1 commercial and operational modules enabled per BrandType
export const BRAND_TYPE_MODULES: Record<BrandType, readonly FeatureModuleKey[]> = {
  HOME_KITCHEN: [
    'ORDERS_ONLINE',
    'CATALOG',
    'BRAND_CORE',
    'HOME_PICKUP',
    'LEDGER',
  ],
  CLOUD_KITCHEN: [
    'ORDERS_ONLINE',
    'CATALOG',
    'BRAND_CORE',
    'TEAM_POS',
    'LEDGER',
  ],
  SINGLE_BRANCH: [
    'ORDERS_ONLINE',
    'ORDERS_DINE_IN',
    'CATALOG',
    'BRAND_CORE',
    'TEAM_POS',
    'LEDGER',
  ],
  MULTI_BRANCH: [
    'ORDERS_ONLINE',
    'ORDERS_DINE_IN',
    'CATALOG',
    'BRAND_CORE',
    'TEAM_POS',
    'LEDGER',
    'MULTI_BRANCH',
  ],
};

// TODO(v2): Deferred commercial add-on modules (LOYALTY, RESERVATIONS, INVENTORY, PROMOTIONS)
// Canonical registry of uniform kebab-case 3-segment (<domain>:<resource>:<action>) brand permissions
export const BRAND_PERMISSION_REGISTRY = {
  'brand:ownership:hold': {
    group: 'BRAND_BRANCH',
    moduleKey: 'BRAND_CORE',
    label: 'Brand Owner Principal',
    description:
      'Exclusive single-owner principal permission required to appoint or suspend Brand Admins',
    riskLevel: 'ADMINISTRATIVE',
    isOwnerOnly: true,
  },
  'brand:branch:read': {
    group: 'BRAND_BRANCH',
    moduleKey: 'BRAND_CORE',
    label: 'View Branch Details',
    description: 'View branch schedule, address, fulfillment toggles, and status',
    riskLevel: 'STANDARD',
  },
  'brand:branch:update': {
    group: 'BRAND_BRANCH',
    moduleKey: 'BRAND_CORE',
    label: 'Update Branch Operations',
    description:
      'Edit daily operational status, opening hours, contact details, and fulfillment modes',
    riskLevel: 'OPERATIONAL',
  },
  'brand:branch:relocate': {
    group: 'BRAND_BRANCH',
    moduleKey: 'BRAND_CORE',
    label: 'Relocate Branch Address',
    description: 'Change physical street address, postcode sector, city, or geo-coordinates',
    riskLevel: 'ADMINISTRATIVE',
  },
  'brand:branch:deactivate': {
    group: 'BRAND_BRANCH',
    moduleKey: 'BRAND_CORE',
    label: 'Deactivate or Close Branch',
    description:
      'Mark a branch permanently inactive or soft-delete when no unsettled orders remain',
    riskLevel: 'ADMINISTRATIVE',
  },
  'brand:branch:create': {
    group: 'BRAND_BRANCH',
    moduleKey: 'MULTI_BRANCH',
    label: 'Create Brand Branches',
    description: 'Provision additional physical branches or cloud hubs under the brand',
    riskLevel: 'ADMINISTRATIVE',
  },
  'brand:pickup-whitelist:read': {
    group: 'BRAND_BRANCH',
    moduleKey: 'HOME_PICKUP',
    label: 'View Pickup Whitelist',
    description: 'View home-kitchen customer pickup whitelist requests',
    riskLevel: 'STANDARD',
  },
  'brand:pickup-whitelist:review': {
    group: 'BRAND_BRANCH',
    moduleKey: 'HOME_PICKUP',
    label: 'Review Pickup Whitelist',
    description: 'Approve or revoke customer walk-in pickup requests for home kitchens',
    riskLevel: 'OPERATIONAL',
  },
  'brand:support:authorize': {
    group: 'BRAND_BRANCH',
    moduleKey: 'BRAND_CORE',
    label: 'Authorize Platform Support Tickets',
    description: 'Create, approve, and revoke time-bound JIT support tickets for platform staff',
    riskLevel: 'ADMINISTRATIVE',
  },
  'catalog:item:read': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'View Catalog',
    description: 'Read brand and branch-local catalog items, modifiers, and availability states',
    riskLevel: 'STANDARD',
  },
  'catalog:item:create': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'Create Catalog Items',
    description: 'Create new brand or branch-local catalog items and categories',
    riskLevel: 'OPERATIONAL',
  },
  'catalog:item:update': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'Update Catalog Items',
    description: 'Edit dish details, modifiers, tags, and branch availability toggles',
    riskLevel: 'OPERATIONAL',
  },
  'catalog:item:delete': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'Delete Catalog Items',
    description: 'Soft-delete catalog items and categories',
    riskLevel: 'OPERATIONAL',
  },
  'catalog:price:update': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'Update or Propose Prices',
    description: 'Update item prices or submit branch price overrides per pricing policy',
    riskLevel: 'FINANCIAL',
  },
  'catalog:price:review': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'Review Branch Price Overrides',
    description: 'Approve or reject pending branch catalog price override proposals',
    riskLevel: 'FINANCIAL',
  },
  'catalog:policy:read': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'View Pricing Policy',
    description: 'Inspect brand-wide or branch-level catalog pricing and floor discount guardrails',
    riskLevel: 'STANDARD',
  },
  'catalog:policy:update': {
    group: 'CATALOG_PRICING',
    moduleKey: 'CATALOG',
    label: 'Configure Pricing & Discount Policy',
    description: 'Configure catalog pricing modes, floor discount presets, and refund ceilings',
    riskLevel: 'ADMINISTRATIVE',
  },
  'orders:order:read': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'View Branch Orders',
    description: 'Read live POS, KDS queue, and online orders for assigned branches',
    riskLevel: 'STANDARD',
  },
  'orders:order:place': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Place Takeaway & Counter Orders',
    description: 'Create takeaway, delivery, or counter POS orders',
    riskLevel: 'STANDARD',
  },
  'orders:dine-in:place': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_DINE_IN',
    label: 'Place Dine-In Orders',
    description: 'Create and manage in-venue dine-in orders',
    riskLevel: 'STANDARD',
  },
  'orders:order:transition': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Advance Kitchen & Order Status',
    description: 'Progress orders through ACCEPTED, PREPARING, READY_FOR_PICKUP, and COMPLETED',
    riskLevel: 'STANDARD',
  },
  'orders:order:cancel': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Cancel Active Orders',
    description: 'Cancel or reject active orders prior to completion',
    riskLevel: 'OPERATIONAL',
  },
  'orders:order:settle': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Settle POS Bills',
    description: 'Capture payment and settle open POS orders',
    riskLevel: 'FINANCIAL',
  },
  'orders:discount:apply': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Apply Customer Floor Discounts',
    description: 'Apply preset or custom order discounts within PricingPolicy percentage caps',
    riskLevel: 'OPERATIONAL',
  },
  'orders:comp:waive': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Issue 100% Comp Waive-Offs',
    description: 'Waive 100% of an order for promotional/recovery guests with audit reason',
    riskLevel: 'FINANCIAL',
  },
  'orders:refund:create': {
    group: 'POS_ORDERS',
    moduleKey: 'ORDERS_ONLINE',
    label: 'Issue Order Refunds',
    description: 'Process order refunds within PricingPolicy monetary caps',
    riskLevel: 'FINANCIAL',
  },
  'ledger:entry:read': {
    group: 'LEDGER_TEAM',
    moduleKey: 'LEDGER',
    label: 'View Financial Ledger & Shield',
    description:
      'Inspect double-entry settlement, free turnover shield progress, and payout entries',
    riskLevel: 'FINANCIAL',
  },
  'ledger:saved-card:read': {
    group: 'LEDGER_TEAM',
    moduleKey: 'LEDGER',
    label: 'View Saved Billing Cards',
    description: 'View tokenized B2B subscription cards on file for the brand',
    riskLevel: 'STANDARD',
  },
  'ledger:saved-card:manage': {
    group: 'LEDGER_TEAM',
    moduleKey: 'LEDGER',
    label: 'Manage Saved Billing Cards',
    description: 'Add, set primary, or remove tokenized B2B subscription cards',
    riskLevel: 'FINANCIAL',
  },
  'staff:member:read': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'View Branch Staff',
    description: 'View branch staff directory, profiles, and branch assignments',
    riskLevel: 'STANDARD',
  },
  'staff:member:create': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Onboard Branch Staff',
    description: 'Create staff accounts and assign initial branch roles',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:member:update': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Update Staff & Direct Rules',
    description: 'Edit staff profiles, role assignments, and direct ALLOW/DENY rules',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:member:suspend': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Suspend Staff',
    description: 'Temporarily suspend active brand staff accounts',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:member:reinstate': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Reinstate Staff',
    description: 'Restore suspended brand staff accounts back to active status',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:member:offboard': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Offboard Staff Accounts',
    description: 'Permanently offboard staff accounts from the brand',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:pin:update': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Manage Staff POS PINs',
    description: 'Set or reset 6-digit POS keypad PINs',
    riskLevel: 'OPERATIONAL',
  },
  'staff:role:read': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'View PBAC Roles',
    description: 'Inspect system and custom PBAC roles',
    riskLevel: 'STANDARD',
  },
  'staff:role:create': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Create Custom PBAC Roles',
    description: 'Create custom PBAC roles within eligible brand module permissions',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:role:update': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Update Custom PBAC Roles',
    description: 'Edit custom PBAC role permission sets',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:role:delete': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Delete Custom PBAC Roles',
    description: 'Soft-delete unused custom PBAC roles',
    riskLevel: 'ADMINISTRATIVE',
  },
  'pos:terminal:read': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'View POS Terminals & Health',
    description: 'View paired POS/KDS/Kiosk terminals, heartbeat health, and hardware requests',
    riskLevel: 'STANDARD',
  },
  'pos:terminal:pair': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Pair POS Terminals & Request Hardware',
    description:
      'Generate terminal pairing codes, authorize via OTP, and request pre-configured hardware',
    riskLevel: 'ADMINISTRATIVE',
  },
  'pos:terminal:unpair': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Unpair Clean POS Terminal',
    description: 'Unpair local terminal when zero unsynced offline orders remain',
    riskLevel: 'ADMINISTRATIVE',
  },
  'pos:terminal:force-unpair': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Break-Glass Force-Unpair Terminal',
    description:
      'Force-unpair terminal after downloading encrypted per-brand offline recovery backup',
    riskLevel: 'ADMINISTRATIVE',
  },
  'pos:terminal:revoke': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Revoke POS Terminals',
    description: 'Remotely revoke compromised or retired POS terminals',
    riskLevel: 'ADMINISTRATIVE',
  },
  'pos:recovery:import': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Import Offline Recovery Backup',
    description: 'Upload and replay encrypted per-brand offline recovery exports',
    riskLevel: 'FINANCIAL',
  },
  'pos:recovery:rotate-key': {
    group: 'LEDGER_TEAM',
    moduleKey: 'TEAM_POS',
    label: 'Rotate Brand Recovery Keypair',
    description: 'Rotate silent per-brand asymmetric recovery encryption keypair',
    riskLevel: 'ADMINISTRATIVE',
  },
} as const satisfies Record<string, PermissionDefinition>;

export type BrandOwnerPermission = keyof typeof BRAND_PERMISSION_REGISTRY;

export type BrandPermission = Exclude<BrandOwnerPermission, 'brand:ownership:hold'>;

export const BRAND_OWNER_PERMISSIONS = Object.keys(
  BRAND_PERMISSION_REGISTRY,
) as unknown as readonly [
  BrandOwnerPermission,
  ...BrandOwnerPermission[],
];

export const BRAND_PERMISSIONS = Object.keys(BRAND_PERMISSION_REGISTRY).filter(
  (k) => k !== 'brand:ownership:hold',
) as unknown as readonly [
  BrandPermission,
  ...BrandPermission[],
];

// Resolves the eligible brand-level permission ceiling for a given BrandType, add-ons, and discount flag
export function resolveEligiblePermissionsForBrand(
  brandType: BrandType,
  extraActiveModules: readonly FeatureModuleKey[],
  enableCustomerDiscounts: boolean,
): BrandOwnerPermission[] {
  const activeModules = new Set<FeatureModuleKey>(BRAND_TYPE_MODULES[brandType]);
  for (const mod of extraActiveModules) {
    activeModules.add(mod);
  }
  return (Object.keys(BRAND_PERMISSION_REGISTRY) as BrandOwnerPermission[]).filter((perm) => {
    if (perm === 'orders:discount:apply' && !enableCustomerDiscounts) {
      return false;
    }
    const def = BRAND_PERMISSION_REGISTRY[perm] as PermissionDefinition;
    return activeModules.has(def.moduleKey);
  });
}

export interface BrandPermissionCatalogEntry extends PermissionDefinition {
  readonly key: BrandOwnerPermission;
  readonly isOwnerOnly: boolean;
  readonly riskLabel: string;
  readonly riskDescription: string;
  readonly requiresConsent: boolean;
  readonly requiresAuditReason: boolean;
}

export const BRAND_PERMISSION_CATALOG: readonly BrandPermissionCatalogEntry[] = (
  Object.keys(BRAND_PERMISSION_REGISTRY) as BrandOwnerPermission[]
).map((key) => {
  const def = BRAND_PERMISSION_REGISTRY[key] as PermissionDefinition;
  const riskMeta = PERMISSION_RISK_METADATA[def.riskLevel];
  return {
    key,
    group: def.group,
    moduleKey: def.moduleKey,
    label: def.label,
    description: def.description,
    riskLevel: def.riskLevel,
    isOwnerOnly: Boolean(def.isOwnerOnly),
    riskLabel: riskMeta.label,
    riskDescription: riskMeta.description,
    requiresConsent: riskMeta.requiresConsent,
    requiresAuditReason: riskMeta.requiresAuditReason,
  };
});

export interface SystemRoleDefinition {
  readonly description: string;
  readonly permissions: readonly BrandOwnerPermission[];
}

export const SYSTEM_ROLE_DEFINITIONS = {
  BRAND_OWNER: {
    description: 'Single legal & billing Brand Owner with unrestricted brand & branch authority',
    permissions: Array.from(BRAND_OWNER_PERMISSIONS),
  },
  BRAND_ADMIN: {
    description:
      'Delegated brand executive with full operational & multi-branch control (managed/suspended only by Brand Owner)',
    permissions: Array.from(BRAND_PERMISSIONS),
  },
  OPERATIONAL_MANAGER: {
    description: 'Regional/multi-branch operational manager across assigned branches',
    permissions: [
      'brand:branch:read',
      'brand:branch:update',
      'brand:branch:relocate',
      'brand:branch:create',
      'brand:pickup-whitelist:read',
      'brand:pickup-whitelist:review',
      'brand:support:authorize',
      'catalog:item:read',
      'catalog:item:create',
      'catalog:item:update',
      'catalog:item:delete',
      'catalog:price:update',
      'catalog:price:review',
      'catalog:policy:read',
      'orders:order:read',
      'orders:order:place',
      'orders:dine-in:place',
      'orders:order:transition',
      'orders:order:cancel',
      'orders:order:settle',
      'orders:discount:apply',
      'orders:comp:waive',
      'orders:refund:create',
      'ledger:entry:read',
      'ledger:saved-card:read',
      'staff:member:read',
      'staff:member:create',
      'staff:member:update',
      'staff:member:suspend',
      'staff:member:reinstate',
      'staff:pin:update',
      'staff:role:read',
      'staff:role:create',
      'staff:role:update',
      'pos:terminal:read',
      'pos:terminal:pair',
      'pos:terminal:unpair',
      'pos:terminal:revoke',
      'pos:recovery:import',
    ],
  },
  BRANCH_MANAGER: {
    description: 'Branch manager handling daily floor operations, pricing proposals, and staff',
    permissions: [
      'brand:branch:read',
      'brand:branch:update',
      'brand:pickup-whitelist:read',
      'brand:pickup-whitelist:review',
      'catalog:item:read',
      'catalog:item:create',
      'catalog:item:update',
      'catalog:item:delete',
      'catalog:price:update',
      'catalog:policy:read',
      'orders:order:read',
      'orders:order:place',
      'orders:dine-in:place',
      'orders:order:transition',
      'orders:order:cancel',
      'orders:order:settle',
      'orders:discount:apply',
      'orders:comp:waive',
      'orders:refund:create',
      'staff:member:read',
      'staff:member:create',
      'staff:member:update',
      'staff:pin:update',
      'staff:role:read',
      'pos:terminal:read',
      'pos:terminal:pair',
      'pos:terminal:unpair',
    ],
  },
  SHIFT_SUPERVISOR: {
    description: 'Shift lead with order settlement, floor discounts, and status toggle rights',
    permissions: [
      'brand:branch:read',
      'brand:branch:update',
      'orders:order:read',
      'orders:order:place',
      'orders:dine-in:place',
      'orders:order:transition',
      'orders:order:cancel',
      'orders:order:settle',
      'orders:discount:apply',
    ],
  },
  CASHIER: {
    description: 'Front-of-house cashier for order taking and bill settlement',
    permissions: [
      'orders:order:read',
      'orders:order:place',
      'orders:dine-in:place',
      'orders:order:settle',
    ],
  },
  KITCHEN_STAFF: {
    description: 'Kitchen display and order fulfillment staff',
    permissions: [
      'orders:order:read',
      'orders:order:transition',
    ],
  },
  STAFF: {
    description: 'Lightweight helper role for home kitchens and small single-site teams',
    permissions: [
      'brand:branch:read',
      'brand:branch:update',
      'orders:order:read',
      'orders:order:place',
      'orders:order:transition',
      'orders:order:settle',
    ],
  },
} as const satisfies Record<string, SystemRoleDefinition>;

export type SystemRoleName = keyof typeof SYSTEM_ROLE_DEFINITIONS;

export const BRAND_OWNER_ROLE_NAME: SystemRoleName = 'BRAND_OWNER';

export const BRAND_ADMIN_ROLE_NAME: SystemRoleName = 'BRAND_ADMIN';

export const STAFF_SUSPENSION_REASON_MIN_LENGTH = 5;

export const STANDARD_OPERATIONAL_ROLE_NAMES = [
  'BRAND_ADMIN',
  'OPERATIONAL_MANAGER',
  'BRANCH_MANAGER',
  'SHIFT_SUPERVISOR',
  'CASHIER',
  'KITCHEN_STAFF',
  'STAFF',
] as const satisfies readonly SystemRoleName[];

export const SYSTEM_ROLE_PERMISSIONS: Record<SystemRoleName, readonly BrandOwnerPermission[]> =
  Object.fromEntries(
    (Object.keys(SYSTEM_ROLE_DEFINITIONS) as SystemRoleName[]).map((roleName) => [
      roleName,
      SYSTEM_ROLE_DEFINITIONS[roleName].permissions,
    ]),
  ) as unknown as Record<SystemRoleName, readonly BrandOwnerPermission[]>;
