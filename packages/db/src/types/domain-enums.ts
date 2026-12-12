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

export type MenuSelectionMode = 'ALL_BRAND_ITEMS' | 'SELECTED_ITEMS_ONLY';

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
