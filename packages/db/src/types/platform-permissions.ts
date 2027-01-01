import type { BrandOwnerPermission } from './brand-permissions.ts';
import type { BuiltinPermissionRiskLevel } from './permission-risk.ts';

// Operational domain groupings for platform staff PBAC roles
export type PlatformPermissionDomainGroup =
  | 'BRAND_OVERSIGHT'
  | 'BILLING_PRICING'
  | 'LEGAL_COMPLIANCE'
  | 'PLATFORM_IAM'
  | 'SUPPORT_HARDWARE';

export interface PlatformPermissionDefinition {
  readonly group: PlatformPermissionDomainGroup;
  readonly label: string;
  readonly description: string;
  readonly riskLevel: BuiltinPermissionRiskLevel;
}

// Canonical registry of uniform kebab-case 3-segment (<domain>:<resource>:<action>) platform permissions
export const PLATFORM_PERMISSION_REGISTRY = {
  'platform:brand:read': {
    group: 'BRAND_OVERSIGHT',
    label: 'View Brands & Subscriptions',
    description: 'Inspect registered brands, branches, and active subscription terms',
    riskLevel: 'STANDARD',
  },
  'platform:brand:create': {
    group: 'BRAND_OVERSIGHT',
    label: 'Create Brand via Admin Console',
    description: 'Onboard a new brand directly from the platform operations console',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:brand:status-update': {
    group: 'BRAND_OVERSIGHT',
    label: 'Update Brand Operational Status',
    description: 'Activate or deactivate a brand subject to statutory notice period rules',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:brand:notice-issue': {
    group: 'LEGAL_COMPLIANCE',
    label: 'Issue Mandatory Statutory Notice',
    description: 'Issue advance fee-change or deactivation notice (ACTIVE -> NOTICE_PERIOD)',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:risk-hold:read': {
    group: 'LEGAL_COMPLIANCE',
    label: 'View Brand Risk Holds',
    description: 'Inspect active and historical brand risk holds and loophole investigation notes',
    riskLevel: 'STANDARD',
  },
  'platform:risk-hold:place': {
    group: 'LEGAL_COMPLIANCE',
    label: 'Place Brand Risk Hold',
    description: 'Place a payout or order hold for fraud, KYC/tax, or platform loophole review',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:risk-hold:resolve': {
    group: 'LEGAL_COMPLIANCE',
    label: 'Resolve or Escalate Risk Hold',
    description: 'Clear a risk hold and release held funds or escalate to deactivation',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:compliance-log:read': {
    group: 'LEGAL_COMPLIANCE',
    label: 'View Billing & Compliance Audit Log',
    description: 'Inspect immutable legal agreement acceptances, term locks, and hold logs',
    riskLevel: 'STANDARD',
  },
  'platform:loyalty:audit': {
    group: 'LEGAL_COMPLIANCE',
    label: 'Audit & Freeze Loyalty Entries',
    description: 'Place compliance holds or clawbacks on loyalty ledger entries',
    riskLevel: 'FINANCIAL',
  },
  'platform:billing-plan:read': {
    group: 'BILLING_PRICING',
    label: 'View Regional Billing Plans',
    description: 'Inspect regional subscription rates, commission %, and free turnover shields',
    riskLevel: 'STANDARD',
  },
  'platform:billing-plan:create': {
    group: 'BILLING_PRICING',
    label: 'Create Regional Billing Plan',
    description: 'Define a new regional billing plan tier',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-plan:update': {
    group: 'BILLING_PRICING',
    label: 'Update Regional Billing Plan',
    description: 'Adjust regional plan rates or free turnover shield amounts for future signups',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-plan:delete': {
    group: 'BILLING_PRICING',
    label: 'Archive Regional Billing Plan',
    description: 'Soft-delete unused regional billing plans',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-addon:read': {
    group: 'BILLING_PRICING',
    label: 'View Regional Add-On Policies',
    description: 'Inspect regional commercial add-on module fees',
    riskLevel: 'STANDARD',
  },
  'platform:billing-addon:create': {
    group: 'BILLING_PRICING',
    label: 'Create Regional Add-On Policy',
    description: 'Create a free (0.00) or chargeable regional module add-on',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-addon:update': {
    group: 'BILLING_PRICING',
    label: 'Update Regional Add-On Policy',
    description: 'Modify regional module add-on pricing',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-addon:delete': {
    group: 'BILLING_PRICING',
    label: 'Archive Regional Add-On Policy',
    description: 'Soft-delete unused regional module add-ons',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-discount:read': {
    group: 'BILLING_PRICING',
    label: 'View Regional Discount Policies',
    description: 'Inspect regional launch promos, prepaid cycle discounts, and referral bonuses',
    riskLevel: 'STANDARD',
  },
  'platform:billing-discount:create': {
    group: 'BILLING_PRICING',
    label: 'Create Regional Discount Policy',
    description: 'Create regional promo and prepaid discount rules',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-discount:update': {
    group: 'BILLING_PRICING',
    label: 'Update Regional Discount Policy',
    description: 'Tune launch promo % and duration (6 -> 3 -> 1 months) for new signups',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:billing-discount:delete': {
    group: 'BILLING_PRICING',
    label: 'Archive Regional Discount Policy',
    description: 'Soft-delete expired regional discount policies',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:payment-gateway:read': {
    group: 'BILLING_PRICING',
    label: 'View Regional Payment Gateways',
    description: 'Inspect configured payment gateways per country',
    riskLevel: 'STANDARD',
  },
  'platform:payment-gateway:create': {
    group: 'BILLING_PRICING',
    label: 'Create Regional Payment Gateway',
    description: 'Enable a regional payment gateway for brand onboarding and payouts',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:payment-gateway:update': {
    group: 'BILLING_PRICING',
    label: 'Update Regional Payment Gateway',
    description: 'Update regional gateway methods, sort order, or default status',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:payment-gateway:delete': {
    group: 'BILLING_PRICING',
    label: 'Archive Regional Payment Gateway',
    description: 'Deactivate an unused regional payment gateway',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:custom-quote:approve': {
    group: 'BILLING_PRICING',
    label: 'Approve & Activate Custom Quote',
    description: 'Set bespoke rates and transition PENDING_CUSTOM_QUOTE subscriptions to ACTIVE',
    riskLevel: 'FINANCIAL',
  },
  'platform:legal-agreement:read': {
    group: 'LEGAL_COMPLIANCE',
    label: 'View Regional Legal Agreements',
    description: 'Inspect versioned regional merchant terms, privacy addenda, and SLA schedules',
    riskLevel: 'STANDARD',
  },
  'platform:legal-agreement:create': {
    group: 'LEGAL_COMPLIANCE',
    label: 'Publish Regional Legal Agreement',
    description: 'Publish a new versioned regional legal agreement with SHA-256 integrity hash',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:legal-agreement:update': {
    group: 'LEGAL_COMPLIANCE',
    label: 'Update Regional Legal Agreement',
    description: 'Update draft regional agreements or toggle active status',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:role:read': {
    group: 'PLATFORM_IAM',
    label: 'View Platform Staff Roles',
    description: 'Inspect platform staff PBAC roles and permission sets',
    riskLevel: 'STANDARD',
  },
  'platform:role:create': {
    group: 'PLATFORM_IAM',
    label: 'Create Platform Staff Role',
    description: 'Add a new custom platform staff PBAC role',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:role:update': {
    group: 'PLATFORM_IAM',
    label: 'Update Platform Staff Role',
    description: 'Modify permissions on a custom platform staff PBAC role',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:role:delete': {
    group: 'PLATFORM_IAM',
    label: 'Delete Platform Staff Role',
    description: 'Soft-delete an unused custom platform staff PBAC role',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:staff:assign-role': {
    group: 'PLATFORM_IAM',
    label: 'Assign Platform Staff Role',
    description: 'Assign a PlatformStaffRole bundle to an internal platform staff member',
    riskLevel: 'ADMINISTRATIVE',
  },
  'platform:terminal:create': {
    group: 'SUPPORT_HARDWARE',
    label: 'Fulfill Hardware Provisioning Requests',
    description: 'Fulfill branch terminal hardware requests into PRE_PROVISIONED devices',
    riskLevel: 'OPERATIONAL',
  },
  'platform:support:catalog-override': {
    group: 'SUPPORT_HARDWARE',
    label: 'JIT Support: Catalog Override',
    description: 'Execute brand-authorized JIT support catalog edits via SupportTicket',
    riskLevel: 'OPERATIONAL',
  },
  'platform:support:branch-override': {
    group: 'SUPPORT_HARDWARE',
    label: 'JIT Support: Branch Status Override',
    description: 'Execute brand-authorized JIT support branch status overrides via SupportTicket',
    riskLevel: 'OPERATIONAL',
  },
  'platform:support:billing-settle': {
    group: 'SUPPORT_HARDWARE',
    label: 'JIT Support: Billing Settlement',
    description: 'Execute brand-authorized JIT support merchant settlements via SupportTicket',
    riskLevel: 'FINANCIAL',
  },
  'platform:support:loyalty-policy': {
    group: 'SUPPORT_HARDWARE',
    label: 'JIT Support: Loyalty Policy Override',
    description: 'Execute brand-authorized JIT support loyalty policy toggles via SupportTicket',
    riskLevel: 'OPERATIONAL',
  },
} as const satisfies Record<string, PlatformPermissionDefinition>;

export type { BrandOwnerPermission };

export type PlatformPermission = keyof typeof PLATFORM_PERMISSION_REGISTRY;

export const PLATFORM_ADMIN_PERMISSIONS = Object.keys(
  PLATFORM_PERMISSION_REGISTRY,
) as unknown as readonly [
  PlatformPermission,
  ...PlatformPermission[],
];

export const PLATFORM_SUPPORT_SCOPES = [
  'platform:support:branch-override',
  'platform:support:catalog-override',
  'platform:support:billing-settle',
  'platform:support:loyalty-policy',
] as const satisfies readonly PlatformPermission[];

export type PlatformSupportScope = (typeof PLATFORM_SUPPORT_SCOPES)[number];

export type PlatformAdminPermission = PlatformPermission;

export interface PlatformSystemRoleDefinition {
  readonly description: string;
  readonly permissions: readonly PlatformPermission[];
}

export const PLATFORM_SYSTEM_ROLE_DEFINITIONS = {
  PLATFORM_SUPER_ADMIN: {
    description:
      'Unrestricted platform administration across billing, legal agreements, risk holds, and support',
    permissions: Array.from(PLATFORM_ADMIN_PERMISSIONS),
  },
  PLATFORM_BILLING_FINANCE: {
    description:
      'Manages regional billing plans, add-ons, discount policies, payment gateways, and custom quotes',
    permissions: [
      'platform:brand:read',
      'platform:billing-plan:read',
      'platform:billing-plan:create',
      'platform:billing-plan:update',
      'platform:billing-plan:delete',
      'platform:billing-addon:read',
      'platform:billing-addon:create',
      'platform:billing-addon:update',
      'platform:billing-addon:delete',
      'platform:billing-discount:read',
      'platform:billing-discount:create',
      'platform:billing-discount:update',
      'platform:billing-discount:delete',
      'platform:payment-gateway:read',
      'platform:payment-gateway:create',
      'platform:payment-gateway:update',
      'platform:payment-gateway:delete',
      'platform:custom-quote:approve',
      'platform:compliance-log:read',
      'platform:support:billing-settle',
    ],
  },
  PLATFORM_COMPLIANCE_LEGAL: {
    description:
      'Manages regional legal agreements, statutory notices, risk holds, and compliance audit logs',
    permissions: [
      'platform:brand:read',
      'platform:brand:status-update',
      'platform:brand:notice-issue',
      'platform:risk-hold:read',
      'platform:risk-hold:place',
      'platform:risk-hold:resolve',
      'platform:compliance-log:read',
      'platform:loyalty:audit',
      'platform:legal-agreement:read',
      'platform:legal-agreement:create',
      'platform:legal-agreement:update',
    ],
  },
  PLATFORM_SUPPORT_OPS: {
    description: 'Executes brand-authorized JIT support tickets and terminal hardware provisioning',
    permissions: [
      'platform:brand:read',
      'platform:terminal:create',
      'platform:support:catalog-override',
      'platform:support:branch-override',
      'platform:support:loyalty-policy',
    ],
  },
} as const satisfies Record<string, PlatformSystemRoleDefinition>;

export type PlatformSystemRoleName = keyof typeof PLATFORM_SYSTEM_ROLE_DEFINITIONS;

export const CUSTOMER_PERMISSIONS = [
  'storefront:orders:place',
  'storefront:orders:read',
  'loyalty:read',
  'loyalty:redeem',
] as const;

export type CustomerPermission = (typeof CUSTOMER_PERMISSIONS)[number];

export type Permission = BrandOwnerPermission | CustomerPermission | PlatformPermission;
