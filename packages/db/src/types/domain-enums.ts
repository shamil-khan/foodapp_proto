export type PlatformRole = 'PLATFORM_ADMIN' | 'CUSTOMER' | 'DRIVER';

export type PaymentPolicy = 'INSTANT_SPLIT' | 'CENTRAL_ESCROW' | 'CASH_FOCUS';

export type OrderSource = 'DINE_IN' | 'TAKEAWAY' | 'ONLINE_DELIVERY';

export type InStorePaymentMethod = 'CASH' | 'CARD_TERMINAL' | 'ONLINE_GATEWAY';

export type KdsRoutingTarget = 'KITCHEN_SCREEN' | 'BAR_PRINTER' | 'PASTRY_STATION';

export type KitchenType = 'BRAND_BRANCH' | 'HOME_KITCHEN' | 'CLOUD_KITCHEN';

export type OperationalStatus = 'OPEN' | 'BUSY_PAUSED' | 'CLOSED' | 'HOLIDAY';

export type MenuPricingPolicyMode =
  | 'CENTRAL_LOCKED'
  | 'BRANCH_DIRECT'
  | 'BRANCH_APPROVAL_REQUIRED'
  | 'THRESHOLD_HYBRID';

// Controls how a branch inherits brand-wide menu items (where MenuItem.branchId === null):
// - OPT_OUT_DEFAULT: Every brand-wide item is visible on the branch menu automatically unless
//   the branch creates a BranchMenuOverride with isIncluded = false (opt-out).
// - OPT_IN_ONLY: Brand-wide items are hidden by default; the branch only serves its own
//   branch-local items (item.branchId === branch.id) plus brand items explicitly opted in
//   via BranchMenuOverride with isIncluded = true (opt-in).
export type MenuSelectionMode = 'OPT_OUT_DEFAULT' | 'OPT_IN_ONLY';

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
