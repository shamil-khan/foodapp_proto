// UI & RBAC grouping categories for tenant-scoped permissions
export type PermissionDomainGroup =
  | 'BRAND_BRANCH'
  | 'CATALOG_PRICING'
  | 'POS_ORDERS'
  | 'LEDGER_TEAM';

// Metadata describing a single assignable tenant permission
export interface PermissionDefinition {
  readonly group: PermissionDomainGroup;
  readonly label: string;
  readonly description: string;
}

/**
 * SINGLE SOURCE OF TRUTH FOR TENANT RIGHTS:
 * Add or update any system right here—TypeScript union types, TENANT_PERMISSIONS,
 * TENANT_PERMISSION_CATALOG, and Zod enums derive automatically from this object.
 */
// Canonical registry of all 19 tenant-scoped permissions for restaurant brands and branches
export const TENANT_PERMISSION_REGISTRY = {
  'brand:branches:create': {
    group: 'BRAND_BRANCH',
    label: 'Create Brand Branches',
    description: 'Create new physical branches or cloud hubs under the brand',
  },
  'brand:support:authorize': {
    group: 'BRAND_BRANCH',
    label: 'Authorize Platform Support Tickets',
    description: 'Create, approve, and revoke time-bound JIT support tickets for platform staff',
  },
  'branch:settings:manage': {
    group: 'BRAND_BRANCH',
    label: 'Manage Branch Settings',
    description: 'Edit branch schedule, contact details, fulfillment toggles, and privacy mode',
  },
  'branch:status:manage': {
    group: 'BRAND_BRANCH',
    label: 'Toggle Branch Status',
    description: 'Switch daily operational status (OPEN, BUSY_PAUSED, CLOSED, HOLIDAY)',
  },
  'branch:whitelist:manage': {
    group: 'BRAND_BRANCH',
    label: 'Manage Takeaway Whitelist',
    description: 'Approve or revoke customer walk-in takeaway requests for home kitchens',
  },
  'catalog:menu:manage': {
    group: 'CATALOG_PRICING',
    label: 'Manage Menu & Items',
    description:
      'Create/edit brand or branch-local items, ingredient tags, and branch availability',
  },
  'catalog:price:update': {
    group: 'CATALOG_PRICING',
    label: 'Update or Propose Prices',
    description: 'Update item prices or submit branch price overrides per pricing policy',
  },
  'catalog:price:approve': {
    group: 'CATALOG_PRICING',
    label: 'Approve Branch Price Overrides',
    description: 'Approve or reject pending branch menu price override proposals',
  },
  'pricing:policy:manage': {
    group: 'CATALOG_PRICING',
    label: 'Configure Pricing Policy',
    description: 'Configure brand-wide or branch-level menu pricing and floor discount guardrails',
  },
  'orders:read': {
    group: 'POS_ORDERS',
    label: 'View Branch Orders',
    description: 'Read live POS and online orders for assigned branches',
  },
  'orders:place': {
    group: 'POS_ORDERS',
    label: 'Place POS Orders',
    description: 'Create in-store dine-in or takeaway POS orders',
  },
  'orders:settle': {
    group: 'POS_ORDERS',
    label: 'Settle POS Bills',
    description: 'Capture payment and settle open POS orders',
  },
  'orders:discount:apply': {
    group: 'POS_ORDERS',
    label: 'Apply Floor Discounts',
    description: 'Apply party/event order discounts within PricingPolicy percentage caps',
  },
  'orders:comp:waive': {
    group: 'POS_ORDERS',
    label: 'Issue 100% Comp Waive-Offs',
    description: 'Waive 100% of an order for celebrity/promotional guests with audit reason',
  },
  'orders:refund': {
    group: 'POS_ORDERS',
    label: 'Issue Order Refunds',
    description: 'Process order refunds within PricingPolicy monetary caps',
  },
  'ledger:read': {
    group: 'LEDGER_TEAM',
    label: 'View Financial Ledger',
    description: 'Inspect double-entry settlement and payout entries',
  },
  'staff:roles:manage': {
    group: 'LEDGER_TEAM',
    label: 'Manage Custom Roles',
    description: 'Create, update, and soft-delete custom roles within delegated rights',
  },
  'staff:manage': {
    group: 'LEDGER_TEAM',
    label: 'Manage Branch Staff & Rights',
    description: 'Assign roles and direct ALLOW/DENY permissions to staff within actor rights',
  },
  'pos:devices:pair': {
    group: 'LEDGER_TEAM',
    label: 'Authorize & Manage POS Terminals',
    description:
      'Generate terminal pairing codes, authorize POS/KDS/Kiosk devices via OTP, revoke terminals, and request pre-configured hardware',
  },
} as const satisfies Record<string, PermissionDefinition>;

export type TenantPermission = keyof typeof TENANT_PERMISSION_REGISTRY;

export const TENANT_PERMISSIONS = Object.keys(TENANT_PERMISSION_REGISTRY) as unknown as readonly [
  TenantPermission,
  ...TenantPermission[],
];

export interface TenantPermissionCatalogEntry extends PermissionDefinition {
  readonly key: TenantPermission;
}

// Ordered list of tenant permission definitions with explicit property mapping
export const TENANT_PERMISSION_CATALOG: readonly TenantPermissionCatalogEntry[] = (
  Object.keys(TENANT_PERMISSION_REGISTRY) as TenantPermission[]
).map((key) => {
  const def = TENANT_PERMISSION_REGISTRY[key];
  return {
    key,
    group: def.group,
    label: def.label,
    description: def.description,
  };
});

// Permissions granted exclusively to authenticated storefront CUSTOMER actors
export const CUSTOMER_PERMISSIONS = [
  'storefront:orders:place',
  'storefront:orders:read',
  'loyalty:read',
  'loyalty:redeem',
] as const;

// Time-bound JIT support elevation scopes granted via brand-approved SupportTickets
export const PLATFORM_SUPPORT_SCOPES = [
  'platform:support:branch-override',
  'platform:support:catalog-override',
  'platform:support:billing-settle',
  'platform:support:loyalty-governance',
] as const;

// Permissions granted exclusively to PLATFORM_ADMIN staff
export const PLATFORM_ADMIN_PERMISSIONS = [
  'platform:brands:manage',
  'platform:loyalty:audit',
  'platform:devices:provision',
  'platform:support:branch-override',
  'platform:support:catalog-override',
  'platform:support:billing-settle',
  'platform:support:loyalty-governance',
] as const;

export type CustomerPermission = (typeof CUSTOMER_PERMISSIONS)[number];

export type PlatformSupportScope = (typeof PLATFORM_SUPPORT_SCOPES)[number];

export type PlatformAdminPermission = (typeof PLATFORM_ADMIN_PERMISSIONS)[number];

// Union of all actor-isolated permissions across tenant, customer, and platform domains
export type Permission = TenantPermission | CustomerPermission | PlatformAdminPermission;

export interface SystemRoleDefinition {
  readonly description: string;
  readonly permissions: readonly TenantPermission[];
}

/**
 * SINGLE SOURCE OF TRUTH FOR PREDEFINED SYSTEM ROLES:
 * All roles defined here are seeded with `isSystemRole = true` (immutable via API).
 * Add or adjust predefined roles here without touching bootstrap or PBAC handlers.
 */
// Predefined system roles seeded for simple single-site and multi-branch enterprise brands
export const SYSTEM_ROLE_DEFINITIONS = {
  OWNER: {
    description: 'Full brand and single-location ownership with all rights',
    permissions: Array.from(TENANT_PERMISSIONS),
  },
  BRAND_OWNER: {
    description: 'Multi-branch brand owner with unrestricted brand & branch governance',
    permissions: Array.from(TENANT_PERMISSIONS),
  },
  OPERATIONAL_MANAGER: {
    description: 'Regional/multi-branch operational manager across assigned branches',
    permissions: [
      'brand:branches:create',
      'brand:support:authorize',
      'branch:settings:manage',
      'branch:status:manage',
      'branch:whitelist:manage',
      'catalog:menu:manage',
      'catalog:price:update',
      'catalog:price:approve',
      'orders:read',
      'orders:place',
      'orders:settle',
      'orders:discount:apply',
      'orders:comp:waive',
      'orders:refund',
      'ledger:read',
      'staff:roles:manage',
      'staff:manage',
      'pos:devices:pair',
    ],
  },
  BRANCH_MANAGER: {
    description: 'Branch manager handling daily floor operations, pricing proposals, and staff',
    permissions: [
      'branch:settings:manage',
      'branch:status:manage',
      'branch:whitelist:manage',
      'catalog:menu:manage',
      'catalog:price:update',
      'orders:read',
      'orders:place',
      'orders:settle',
      'orders:discount:apply',
      'orders:comp:waive',
      'orders:refund',
      'staff:roles:manage',
      'staff:manage',
      'pos:devices:pair',
    ],
  },
  SHIFT_SUPERVISOR: {
    description: 'Shift lead with order settlement, floor discounts, and status toggle rights',
    permissions: [
      'branch:status:manage',
      'orders:read',
      'orders:place',
      'orders:settle',
      'orders:discount:apply',
    ],
  },
  CASHIER: {
    description: 'Front-of-house cashier for order taking and bill settlement',
    permissions: [
      'orders:read',
      'orders:place',
      'orders:settle',
    ],
  },
  KITCHEN_STAFF: {
    description: 'Kitchen display and order fulfillment staff',
    permissions: [
      'orders:read',
    ],
  },
  STAFF: {
    description: 'Lightweight helper role for home kitchens and small single-site teams',
    permissions: [
      'branch:status:manage',
      'orders:read',
      'orders:place',
      'orders:settle',
    ],
  },
} as const satisfies Record<string, SystemRoleDefinition>;

export type SystemRoleName = keyof typeof SYSTEM_ROLE_DEFINITIONS;

// Flat lookup map of role name to allowed TenantPermission array
export const SYSTEM_ROLE_PERMISSIONS: Record<SystemRoleName, readonly TenantPermission[]> =
  Object.fromEntries(
    (Object.keys(SYSTEM_ROLE_DEFINITIONS) as SystemRoleName[]).map((roleName) => [
      roleName,
      SYSTEM_ROLE_DEFINITIONS[roleName].permissions,
    ]),
  ) as unknown as Record<SystemRoleName, readonly TenantPermission[]>;
