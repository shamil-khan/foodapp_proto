// Centralized OpenAPI endpoint path constants and TanStack Query key factories (Facade)
export const API_ROUTES = {
  AUTH: {
    ME: '/api/me',
    POS_LOGIN: '/api/pos/auth/login',
    POS_PIN_LOGIN: '/api/pos/auth/pin-login',
    POS_SWITCH_BRANCH: '/api/pos/auth/switch-branch',
    POS_LOGOUT: '/api/pos/auth/logout',
  },
  ONBOARDING: {
    OPTIONS: '/api/billing/onboarding-options',
    REQUEST_OTP: '/api/brands/register/request-otp',
    REGISTER_BRAND: '/api/brands/register',
  },
  BRAND: {
    SETTINGS: '/api/pos/brands/settings',
    RECOVERY_KEY_ROTATE: '/api/pos/brands/recovery-key/rotate',
    BRANCHES: '/api/pos/brands/branches',
    BRANCH_STATUS: '/api/pos/brands/branches/{branchId}/status',
    BRANCH_RELOCATE: '/api/pos/brands/branches/{branchId}/relocate',
    BRANCH_DEACTIVATE: '/api/pos/brands/branches/{branchId}/deactivate',
  },
  CATALOG: {
    BRANCH_ITEMS: '/api/pos/catalog/branches/{branchId}/items',
    DISCOUNT_PRESETS: '/api/pos/catalog/discount-presets',
    DISCOUNT_PRESET_BY_ID: '/api/pos/catalog/discount-presets/{presetId}',
  },
  BILLING: {
    MERCHANT: '/api/billing/merchant',
    SUBSCRIPTION: '/api/billing/subscription',
    CARDS: '/api/billing/cards',
    CARD_PRIMARY: '/api/billing/cards/{cardId}/primary',
    CARD_BY_ID: '/api/billing/cards/{cardId}',
    SETTLE_MERCHANT: '/api/billing/merchants/{brandId}/settle',
  },
  PLATFORM: {
    BRANDS: '/api/admin/brands',
    BRAND_STATUS: '/api/admin/brands/{brandId}/status',
    POLICIES: '/api/billing/admin/policies',
    PLANS: '/api/billing/admin/plans',
    DISCOUNTS: '/api/billing/admin/discounts',
    ACTIVATE_QUOTE: '/api/billing/admin/subscriptions/{brandId}/activate-quote',
    ISSUE_NOTICE: '/api/billing/admin/subscriptions/{brandId}/issue-notice',
    LEGAL_AGREEMENTS: '/api/billing/admin/legal-agreements',
    RISK_HOLDS: '/api/billing/admin/risk-holds',
    RESOLVE_RISK_HOLD: '/api/billing/admin/risk-holds/{holdId}/resolve',
    COMPLIANCE_LOGS: '/api/billing/admin/compliance-logs',
    ROLES: '/api/admin/roles',
    ROLE_BY_ID: '/api/admin/roles/{roleId}',
    STAFF: '/api/admin/staff',
    STAFF_ASSIGN_ROLE: '/api/admin/staff/{userId}/role',
    LOYALTY_GOVERNANCE: '/api/loyalty/governance',
  },
  DEVICES: {
    CONTEXT: '/api/pos/device/context',
    PAIR_REQUEST: '/api/pos/device/pair/request',
    PAIR_VERIFY: '/api/pos/device/pair/verify',
    DEV_PAIR: '/api/pos/devices/dev-pair',
    UNPAIR: '/api/pos/device/unpair',
    STATION_AVAILABILITY: '/api/pos/devices/station-availability',
    LIST: '/api/pos/devices',
    REVOKE: '/api/pos/devices/{deviceId}/revoke',
    PROVISIONING_REQUESTS: '/api/pos/device-provisioning-requests',
  },
  TEAM_ROLES: {
    PERMISSIONS: '/api/pos/roles/permissions',
    ROLES: '/api/pos/roles',
    ROLE_BY_ID: '/api/pos/roles/{roleId}',
    STAFF: '/api/pos/staff',
    STAFF_BY_ID: '/api/pos/staff/{staffId}',
    STAFF_UPLOAD: '/api/pos/staff/upload',
    STAFF_BRANCH_ACCESS: '/api/pos/staff/{staffId}/branch-access',
    STAFF_SUSPEND: '/api/pos/staff/{staffId}/suspend',
    STAFF_REINSTATE: '/api/pos/staff/{staffId}/reinstate',
    STAFF_PIN: '/api/pos/staff/{staffId}/pin',
  },
} as const;

export const billingKeys = {
  all: [
    'billing',
  ] as const,
  onboardingOptions: (countryCode: string, brandType: string) =>
    [
      ...billingKeys.all,
      'onboarding-options',
      countryCode,
      brandType,
    ] as const,
  merchant: () =>
    [
      ...billingKeys.all,
      'merchant',
    ] as const,
  subscription: () =>
    [
      ...billingKeys.all,
      'subscription',
    ] as const,
  cards: () =>
    [
      ...billingKeys.all,
      'cards',
    ] as const,
} as const;

export const catalogKeys = {
  all: [
    'pos-catalog',
  ] as const,
  branchItems: (branchId: string) =>
    [
      ...catalogKeys.all,
      'branch-items',
      branchId,
    ] as const,
  discountPresets: () =>
    [
      ...catalogKeys.all,
      'discount-presets',
    ] as const,
} as const;

export const platformAdminKeys = {
  all: [
    'platform-admin',
  ] as const,
  brands: () =>
    [
      ...platformAdminKeys.all,
      'brands',
    ] as const,
  policies: (countryCode: string) =>
    [
      ...platformAdminKeys.all,
      'policies',
      countryCode,
    ] as const,
  legalAgreements: (countryCode?: string) =>
    [
      ...platformAdminKeys.all,
      'legal-agreements',
      countryCode ?? 'ALL',
    ] as const,
  riskHolds: (brandId?: string) =>
    [
      ...platformAdminKeys.all,
      'risk-holds',
      brandId ?? 'ALL',
    ] as const,
  complianceLogs: (brandId?: string) =>
    [
      ...platformAdminKeys.all,
      'compliance-logs',
      brandId ?? 'ALL',
    ] as const,
  roles: () =>
    [
      ...platformAdminKeys.all,
      'roles',
    ] as const,
  staff: () =>
    [
      ...platformAdminKeys.all,
      'staff',
    ] as const,
} as const;

export const posTeamKeys = {
  all: [
    'pos-team',
  ] as const,
  permissions: () =>
    [
      ...posTeamKeys.all,
      'permissions',
    ] as const,
  roles: () =>
    [
      ...posTeamKeys.all,
      'roles',
    ] as const,
  staff: (includeSuspended = false) =>
    [
      ...posTeamKeys.all,
      'staff',
      includeSuspended,
    ] as const,
  devices: (branchId: string) =>
    [
      ...posTeamKeys.all,
      'devices',
      branchId,
    ] as const,
  provisioningRequests: () =>
    [
      ...posTeamKeys.all,
      'provisioning-requests',
    ] as const,
  stationAvailability: (brandHandle: string, branchId: string, stationNumber: string) =>
    [
      ...posTeamKeys.all,
      'station-availability',
      brandHandle,
      branchId,
      stationNumber,
    ] as const,
} as const;
