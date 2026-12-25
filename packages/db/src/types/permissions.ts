// UI & RBAC grouping categories for brand-scoped permissions
export type PermissionDomainGroup =
  | 'BRAND_BRANCH'
  | 'CATALOG_PRICING'
  | 'POS_ORDERS'
  | 'LEDGER_TEAM';

// Built-in 4-tier risk classification (extensible via DB PermissionRiskLevel lookup table)
export type BuiltinPermissionRiskLevel =
  | 'STANDARD'
  | 'OPERATIONAL'
  | 'FINANCIAL'
  | 'ADMINISTRATIVE';

export type PermissionRiskLevel = BuiltinPermissionRiskLevel | (string & {});

export interface PermissionRiskMetadata {
  readonly code: BuiltinPermissionRiskLevel;
  readonly label: string;
  readonly description: string;
  readonly requiresConsent: boolean;
  readonly requiresAuditReason: boolean;
  readonly sortOrder: number;
}

export const PERMISSION_RISK_METADATA: Record<BuiltinPermissionRiskLevel, PermissionRiskMetadata> =
  {
    STANDARD: {
      code: 'STANDARD',
      label: 'Standard Operations',
      description: 'Standard daily floor, order-taking, and read-only operational actions',
      requiresConsent: false,
      requiresAuditReason: false,
      sortOrder: 10,
    },
    OPERATIONAL: {
      code: 'OPERATIONAL',
      label: 'Operational Controls',
      description: 'Operational controls bounded by brand pricing, status, or floor caps',
      requiresConsent: false,
      requiresAuditReason: false,
      sortOrder: 20,
    },
    FINANCIAL: {
      code: 'FINANCIAL',
      label: 'Financial & Revenue Impact',
      description: 'Actions affecting cash settlement, refunds, comp waive-offs, or menu prices',
      requiresConsent: true,
      requiresAuditReason: true,
      sortOrder: 30,
    },
    ADMINISTRATIVE: {
      code: 'ADMINISTRATIVE',
      label: 'Administrative & Security',
      description:
        'Privileged delegation of staff permissions, roles, policies, terminals, or JIT support',
      requiresConsent: true,
      requiresAuditReason: true,
      sortOrder: 40,
    },
  };

// Metadata describing a single brand permission
export interface PermissionDefinition {
  readonly group: PermissionDomainGroup;
  readonly label: string;
  readonly description: string;
  readonly riskLevel: BuiltinPermissionRiskLevel;
  readonly isOwnerOnly?: boolean;
}

// Canonical registry of all 20 brand-scoped permissions (19 assignable + 1 Brand Owner principal)
export const BRAND_PERMISSION_REGISTRY = {
  'brand:ownership': {
    group: 'BRAND_BRANCH',
    label: 'Brand Owner Principal',
    description:
      'Exclusive single-owner principal permission required to appoint or suspend Brand Admins',
    riskLevel: 'ADMINISTRATIVE',
    isOwnerOnly: true,
  },
  'brand:branches:create': {
    group: 'BRAND_BRANCH',
    label: 'Create Brand Branches',
    description: 'Create new physical branches or cloud hubs under the brand',
    riskLevel: 'ADMINISTRATIVE',
  },
  'brand:support:authorize': {
    group: 'BRAND_BRANCH',
    label: 'Authorize Platform Support Tickets',
    description: 'Create, approve, and revoke time-bound JIT support tickets for platform staff',
    riskLevel: 'ADMINISTRATIVE',
  },
  'branch:settings:manage': {
    group: 'BRAND_BRANCH',
    label: 'Manage Branch Settings',
    description: 'Edit branch schedule, contact details, fulfillment toggles, and privacy mode',
    riskLevel: 'OPERATIONAL',
  },
  'branch:status:manage': {
    group: 'BRAND_BRANCH',
    label: 'Toggle Branch Status',
    description: 'Switch daily operational status (OPEN, BUSY_PAUSED, CLOSED, HOLIDAY)',
    riskLevel: 'OPERATIONAL',
  },
  'branch:whitelist:manage': {
    group: 'BRAND_BRANCH',
    label: 'Manage Takeaway Whitelist',
    description: 'Approve or revoke customer walk-in takeaway requests for home kitchens',
    riskLevel: 'OPERATIONAL',
  },
  'catalog:menu:manage': {
    group: 'CATALOG_PRICING',
    label: 'Manage Menu & Items',
    description:
      'Create/edit brand or branch-local items, ingredient tags, and branch availability',
    riskLevel: 'OPERATIONAL',
  },
  'catalog:price:update': {
    group: 'CATALOG_PRICING',
    label: 'Update or Propose Prices',
    description: 'Update item prices or submit branch price overrides per pricing policy',
    riskLevel: 'FINANCIAL',
  },
  'catalog:price:approve': {
    group: 'CATALOG_PRICING',
    label: 'Approve Branch Price Overrides',
    description: 'Approve or reject pending branch menu price override proposals',
    riskLevel: 'FINANCIAL',
  },
  'pricing:policy:manage': {
    group: 'CATALOG_PRICING',
    label: 'Configure Pricing Policy',
    description: 'Configure brand-wide or branch-level menu pricing and floor discount guardrails',
    riskLevel: 'ADMINISTRATIVE',
  },
  'orders:read': {
    group: 'POS_ORDERS',
    label: 'View Branch Orders',
    description: 'Read live POS and online orders for assigned branches',
    riskLevel: 'STANDARD',
  },
  'orders:place': {
    group: 'POS_ORDERS',
    label: 'Place POS Orders',
    description: 'Create in-store dine-in or takeaway POS orders',
    riskLevel: 'STANDARD',
  },
  'orders:settle': {
    group: 'POS_ORDERS',
    label: 'Settle POS Bills',
    description: 'Capture payment and settle open POS orders',
    riskLevel: 'STANDARD',
  },
  'orders:discount:apply': {
    group: 'POS_ORDERS',
    label: 'Apply Floor Discounts',
    description: 'Apply party/event order discounts within PricingPolicy percentage caps',
    riskLevel: 'OPERATIONAL',
  },
  'orders:comp:waive': {
    group: 'POS_ORDERS',
    label: 'Issue 100% Comp Waive-Offs',
    description: 'Waive 100% of an order for celebrity/promotional guests with audit reason',
    riskLevel: 'FINANCIAL',
  },
  'orders:refund': {
    group: 'POS_ORDERS',
    label: 'Issue Order Refunds',
    description: 'Process order refunds within PricingPolicy monetary caps',
    riskLevel: 'FINANCIAL',
  },
  'ledger:read': {
    group: 'LEDGER_TEAM',
    label: 'View Financial Ledger',
    description: 'Inspect double-entry settlement and payout entries',
    riskLevel: 'FINANCIAL',
  },
  'staff:roles:manage': {
    group: 'LEDGER_TEAM',
    label: 'Manage Custom Roles',
    description: 'Create, update, and soft-delete custom roles within delegated permissions',
    riskLevel: 'ADMINISTRATIVE',
  },
  'staff:manage': {
    group: 'LEDGER_TEAM',
    label: 'Manage Branch Staff & Permissions',
    description: 'Assign roles and direct ALLOW/DENY permissions to staff within actor permissions',
    riskLevel: 'ADMINISTRATIVE',
  },
  'pos:devices:pair': {
    group: 'LEDGER_TEAM',
    label: 'Authorize & Manage POS Terminals',
    description:
      'Generate terminal pairing codes, authorize POS/KDS/Kiosk devices via OTP, revoke terminals, and request pre-configured hardware',
    riskLevel: 'ADMINISTRATIVE',
  },
} as const satisfies Record<string, PermissionDefinition>;

export type BrandOwnerPermission = keyof typeof BRAND_PERMISSION_REGISTRY;

export type BrandPermission = Exclude<BrandOwnerPermission, 'brand:ownership'>;

export const BRAND_OWNER_PERMISSIONS = Object.keys(
  BRAND_PERMISSION_REGISTRY,
) as unknown as readonly [
  BrandOwnerPermission,
  ...BrandOwnerPermission[],
];

export const BRAND_PERMISSIONS = Object.keys(BRAND_PERMISSION_REGISTRY).filter(
  (k) => k !== 'brand:ownership',
) as unknown as readonly [
  BrandPermission,
  ...BrandPermission[],
];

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

export const CUSTOMER_PERMISSIONS = [
  'storefront:orders:place',
  'storefront:orders:read',
  'loyalty:read',
  'loyalty:redeem',
] as const;

export const PLATFORM_SUPPORT_SCOPES = [
  'platform:support:branch-override',
  'platform:support:catalog-override',
  'platform:support:billing-settle',
  'platform:support:loyalty-governance',
] as const;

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

export type Permission = BrandOwnerPermission | CustomerPermission | PlatformAdminPermission;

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
