// Global platform account classification stored on "User"."role" (PostgreSQL enum "PlatformRole")
export type PlatformUserRole = 'PLATFORM_ADMIN' | 'CUSTOMER' | 'DRIVER';

// Brand business archetype governing active modules, eligible permissions, and billing plans
export type BrandType = 'SINGLE_BRANCH' | 'MULTI_BRANCH' | 'CLOUD_KITCHEN' | 'HOME_KITCHEN';

// Canonical commercial and operational feature modules enabled by BrandType and active add-ons
export const FEATURE_MODULE_KEYS = [
  'ORDERS_ONLINE',
  'ORDERS_DINE_IN',
  'CATALOG',
  'BRAND_CORE',
  'HOME_PICKUP',
  'MULTI_BRANCH',
  'TEAM_POS',
  'LEDGER',
  'LOYALTY',
] as const;

export type FeatureModuleKey = (typeof FEATURE_MODULE_KEYS)[number];

// TODO(v2): Commercial add-on modules deferred to v2
export type DeferredAddonModuleKey = 'RESERVATIONS' | 'INVENTORY' | 'PROMOTIONS';

// Regional billing plan pricing structure
export type BillingPricingModel =
  | 'FLAT_SUBSCRIPTION'
  | 'COMMISSION_ONLY'
  | 'HYBRID'
  | 'CUSTOM_QUOTE';

// Subscription commitment and billing cadence
export type BillingCycle = 'MONTHLY' | 'HALF_YEARLY' | 'YEARLY' | 'CUSTOM';

// Explicit subscription lifecycle states governed by BrandSubscriptionAggregate
export type BrandSubscriptionStatus =
  | 'ACTIVE'
  | 'PENDING_CUSTOM_QUOTE'
  | 'NOTICE_PERIOD'
  | 'FRAUD_HOLD'
  | 'SUSPENDED';

// Versioned regional legal contract classifications
export type LegalAgreementType =
  | 'MERCHANT_SERVICE_AGREEMENT'
  | 'DATA_PRIVACY_ADDENDUM'
  | 'SLA_AND_NOTICE_SCHEDULE';

// Multi-incident risk hold categories separating app loophole abuse from malicious fraud
export type RiskHoldCategory =
  | 'MALICIOUS_FRAUD'
  | 'COMPLIANCE_KYC_TAX'
  | 'PLATFORM_LOOPHOLE_ABUSE'
  | 'CHARGEBACK_SPIKE'
  | 'UNPAID_SUBSCRIPTION_ARREARS';

export type RiskHoldSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type RiskHoldScope = 'PAYOUTS_ONLY' | 'NEW_ORDERS_AND_PAYOUTS' | 'FULL_BRAND_FREEZE';

export type RiskHoldStatus =
  | 'ACTIVE_HOLD'
  | 'EVIDENCE_REQUESTED'
  | 'UNDER_REVIEW'
  | 'RESOLVED_CLEARED'
  | 'ESCALATED_DEACTIVATED';

export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export type OrderSource = 'DINE_IN' | 'TAKEAWAY' | 'ONLINE_DELIVERY';

export type InStorePaymentMethod = 'CASH' | 'CARD_TERMINAL' | 'ONLINE_GATEWAY';

export type KdsRoutingTarget = 'KITCHEN_SCREEN' | 'BAR_PRINTER' | 'PASTRY_STATION';

export type OperationalStatus = 'OPEN' | 'BUSY_PAUSED' | 'CLOSED' | 'HOLIDAY';

export type MenuPricingPolicyMode =
  | 'CENTRAL_LOCKED'
  | 'BRANCH_DIRECT'
  | 'BRANCH_APPROVAL_REQUIRED'
  | 'THRESHOLD_HYBRID';

// Controls how a branch inherits brand-wide menu items (where CatalogItem.branchId === null):
// - OPT_OUT_DEFAULT: Every brand-wide item is visible on the branch menu automatically unless
//   the branch creates a BranchCatalogOverride with isIncluded = false (opt-out).
// - OPT_IN_ONLY: Brand-wide items are hidden by default; the branch only serves its own
//   branch-local items (item.branchId === branch.id) plus brand items explicitly opted in
//   via BranchCatalogOverride with isIncluded = true (opt-in).
export type CatalogSelectionMode = 'OPT_OUT_DEFAULT' | 'OPT_IN_ONLY';

export type HomePickupPrivacyMode = 'ORDER_ACCEPTANCE' | 'WHITELIST';

export type PriceApprovalStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export type PermissionEffect = 'ALLOW' | 'DENY';

export type SupportTicketStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REVOKED' | 'EXPIRED';

export type TerminalMode = 'POS' | 'KDS' | 'KIOSK';

export type PosDeviceStatus = 'PRE_PROVISIONED' | 'ACTIVE' | 'REVOKED';

export type DeviceProvisioningStatus =
  | 'REQUESTED'
  | 'PRE_PROVISIONED'
  | 'SHIPPED'
  | 'ACTIVATED'
  | 'CANCELLED';

export type OrderMilestone =
  | 'PLACED'
  | 'BRANCH_ACCEPTED'
  | 'FOOD_PREPARING'
  | 'SERVED'
  | 'READY_FOR_COLLECTION'
  | 'DRIVER_ASSIGNED'
  | 'EN_ROUTE'
  | 'DELIVERED'
  | 'CANCELLED';
