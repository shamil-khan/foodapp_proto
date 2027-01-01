// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY
// Generated at: 2027-01-01T01:08:21.285Z
// Run `pnpm db:codegen` after applying new SQL migrations.

export interface TableMeta<TCols extends Record<string, string>, TRow, TInsert = Partial<TRow>> {
  readonly table: string;
  readonly cols: TCols;
  readonly _row?: TRow;
  readonly _insert?: TInsert;
}

export interface AccountRow {
  id: string;
  userId: string;
  accountId: string;
  providerId: string;
  accessToken: string | null;
  refreshToken: string | null;
  idToken: string | null;
  accessTokenExpiresAt: Date | null;
  refreshTokenExpiresAt: Date | null;
  scope: string | null;
  password: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountInsert {
  id?: string;
  userId: string;
  accountId: string;
  providerId: string;
  accessToken?: string | null;
  refreshToken?: string | null;
  idToken?: string | null;
  accessTokenExpiresAt?: Date | null;
  refreshTokenExpiresAt?: Date | null;
  scope?: string | null;
  password?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export const AccountTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    accountId: '"accountId"';
    providerId: '"providerId"';
    accessToken: '"accessToken"';
    refreshToken: '"refreshToken"';
    idToken: '"idToken"';
    accessTokenExpiresAt: '"accessTokenExpiresAt"';
    refreshTokenExpiresAt: '"refreshTokenExpiresAt"';
    scope: '"scope"';
    password: '"password"';
    createdAt: '"createdAt"';
    updatedAt: '"updatedAt"';
  },
  AccountRow,
  AccountInsert
> = {
  table: '"Account"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    accountId: '"accountId"',
    providerId: '"providerId"',
    accessToken: '"accessToken"',
    refreshToken: '"refreshToken"',
    idToken: '"idToken"',
    accessTokenExpiresAt: '"accessTokenExpiresAt"',
    refreshTokenExpiresAt: '"refreshTokenExpiresAt"',
    scope: '"scope"',
    password: '"password"',
    createdAt: '"createdAt"',
    updatedAt: '"updatedAt"',
  },
} as const;

export interface AggregateMementoRow {
  id: string;
  aggregateId: string;
  aggregateType: string;
  version: number;
  snapshot: Record<string, unknown>;
  createdAt: Date;
  createdBy: string | null;
}

export interface AggregateMementoInsert {
  id?: string;
  aggregateId: string;
  aggregateType: string;
  version: number;
  snapshot: Record<string, unknown>;
  createdAt?: Date;
  createdBy?: string | null;
}

export const AggregateMementoTable: TableMeta<
  {
    id: '"id"';
    aggregateId: '"aggregateId"';
    aggregateType: '"aggregateType"';
    version: '"version"';
    snapshot: '"snapshot"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
  },
  AggregateMementoRow,
  AggregateMementoInsert
> = {
  table: '"AggregateMemento"',
  cols: {
    id: '"id"',
    aggregateId: '"aggregateId"',
    aggregateType: '"aggregateType"',
    version: '"version"',
    snapshot: '"snapshot"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
  },
} as const;

export interface BillingAddonPolicyRow {
  id: string;
  countryCode: string;
  currencyCode: string;
  moduleKey: string;
  name: string;
  description: string | null;
  monthlyFee: string;
  perOrderFee: string;
  isActive: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BillingAddonPolicyInsert {
  id?: string;
  countryCode: string;
  currencyCode: string;
  moduleKey: string;
  name: string;
  description?: string | null;
  monthlyFee: string;
  perOrderFee?: string;
  isActive?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BillingAddonPolicyTable: TableMeta<
  {
    id: '"id"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
    moduleKey: '"moduleKey"';
    name: '"name"';
    description: '"description"';
    monthlyFee: '"monthlyFee"';
    perOrderFee: '"perOrderFee"';
    isActive: '"isActive"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BillingAddonPolicyRow,
  BillingAddonPolicyInsert
> = {
  table: '"BillingAddonPolicy"',
  cols: {
    id: '"id"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
    moduleKey: '"moduleKey"',
    name: '"name"',
    description: '"description"',
    monthlyFee: '"monthlyFee"',
    perOrderFee: '"perOrderFee"',
    isActive: '"isActive"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BillingComplianceAuditLogRow {
  id: string;
  brandId: string;
  subscriptionId: string | null;
  agreementId: string | null;
  riskHoldId: string | null;
  eventType: string;
  agreementVersion: string | null;
  agreementSha256: string | null;
  noticeDaysApplied: number | null;
  noticeEffectiveAt: Date | null;
  actorId: string;
  actorSource: string;
  actorIp: string | null;
  actorUserAgent: string | null;
  reason: string;
  createdAt: Date;
}

export interface BillingComplianceAuditLogInsert {
  id?: string;
  brandId: string;
  subscriptionId?: string | null;
  agreementId?: string | null;
  riskHoldId?: string | null;
  eventType: string;
  agreementVersion?: string | null;
  agreementSha256?: string | null;
  noticeDaysApplied?: number | null;
  noticeEffectiveAt?: Date | null;
  actorId: string;
  actorSource: string;
  actorIp?: string | null;
  actorUserAgent?: string | null;
  reason: string;
  createdAt?: Date;
}

export const BillingComplianceAuditLogTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    subscriptionId: '"subscriptionId"';
    agreementId: '"agreementId"';
    riskHoldId: '"riskHoldId"';
    eventType: '"eventType"';
    agreementVersion: '"agreementVersion"';
    agreementSha256: '"agreementSha256"';
    noticeDaysApplied: '"noticeDaysApplied"';
    noticeEffectiveAt: '"noticeEffectiveAt"';
    actorId: '"actorId"';
    actorSource: '"actorSource"';
    actorIp: '"actorIp"';
    actorUserAgent: '"actorUserAgent"';
    reason: '"reason"';
    createdAt: '"createdAt"';
  },
  BillingComplianceAuditLogRow,
  BillingComplianceAuditLogInsert
> = {
  table: '"BillingComplianceAuditLog"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    subscriptionId: '"subscriptionId"',
    agreementId: '"agreementId"',
    riskHoldId: '"riskHoldId"',
    eventType: '"eventType"',
    agreementVersion: '"agreementVersion"',
    agreementSha256: '"agreementSha256"',
    noticeDaysApplied: '"noticeDaysApplied"',
    noticeEffectiveAt: '"noticeEffectiveAt"',
    actorId: '"actorId"',
    actorSource: '"actorSource"',
    actorIp: '"actorIp"',
    actorUserAgent: '"actorUserAgent"',
    reason: '"reason"',
    createdAt: '"createdAt"',
  },
} as const;

export interface BillingDiscountPolicyRow {
  id: string;
  countryCode: string;
  currencyCode: string;
  name: string;
  halfYearlyDiscountPercent: string;
  yearlyDiscountPercent: string;
  launchPromoPercent: string;
  launchPromoMonths: number;
  referralBonusPercent: string;
  isActive: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BillingDiscountPolicyInsert {
  id?: string;
  countryCode: string;
  currencyCode: string;
  name: string;
  halfYearlyDiscountPercent: string;
  yearlyDiscountPercent: string;
  launchPromoPercent: string;
  launchPromoMonths: number;
  referralBonusPercent?: string;
  isActive?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BillingDiscountPolicyTable: TableMeta<
  {
    id: '"id"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
    name: '"name"';
    halfYearlyDiscountPercent: '"halfYearlyDiscountPercent"';
    yearlyDiscountPercent: '"yearlyDiscountPercent"';
    launchPromoPercent: '"launchPromoPercent"';
    launchPromoMonths: '"launchPromoMonths"';
    referralBonusPercent: '"referralBonusPercent"';
    isActive: '"isActive"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BillingDiscountPolicyRow,
  BillingDiscountPolicyInsert
> = {
  table: '"BillingDiscountPolicy"',
  cols: {
    id: '"id"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
    name: '"name"',
    halfYearlyDiscountPercent: '"halfYearlyDiscountPercent"',
    yearlyDiscountPercent: '"yearlyDiscountPercent"',
    launchPromoPercent: '"launchPromoPercent"',
    launchPromoMonths: '"launchPromoMonths"',
    referralBonusPercent: '"referralBonusPercent"',
    isActive: '"isActive"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BillingPlanPolicyRow {
  id: string;
  countryCode: string;
  currencyCode: string;
  brandType: string;
  planCode: string;
  name: string;
  description: string | null;
  pricingModel: string;
  monthlyBaseFee: string;
  commissionRatePercent: string;
  freeTurnoverShieldAmount: string;
  includedModuleKeys: string;
  isActive: boolean;
  sortOrder: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BillingPlanPolicyInsert {
  id?: string;
  countryCode: string;
  currencyCode: string;
  brandType: string;
  planCode: string;
  name: string;
  description?: string | null;
  pricingModel: string;
  monthlyBaseFee: string;
  commissionRatePercent: string;
  freeTurnoverShieldAmount: string;
  includedModuleKeys: string;
  isActive?: boolean;
  sortOrder?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BillingPlanPolicyTable: TableMeta<
  {
    id: '"id"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
    brandType: '"brandType"';
    planCode: '"planCode"';
    name: '"name"';
    description: '"description"';
    pricingModel: '"pricingModel"';
    monthlyBaseFee: '"monthlyBaseFee"';
    commissionRatePercent: '"commissionRatePercent"';
    freeTurnoverShieldAmount: '"freeTurnoverShieldAmount"';
    includedModuleKeys: '"includedModuleKeys"';
    isActive: '"isActive"';
    sortOrder: '"sortOrder"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BillingPlanPolicyRow,
  BillingPlanPolicyInsert
> = {
  table: '"BillingPlanPolicy"',
  cols: {
    id: '"id"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
    brandType: '"brandType"',
    planCode: '"planCode"',
    name: '"name"',
    description: '"description"',
    pricingModel: '"pricingModel"',
    monthlyBaseFee: '"monthlyBaseFee"',
    commissionRatePercent: '"commissionRatePercent"',
    freeTurnoverShieldAmount: '"freeTurnoverShieldAmount"',
    includedModuleKeys: '"includedModuleKeys"',
    isActive: '"isActive"',
    sortOrder: '"sortOrder"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BranchCatalogOverrideRow {
  id: string;
  branchId: string;
  catalogItemId: string;
  isIncluded: boolean;
  isAvailable: boolean;
  priceOverride: string | null;
  pendingPriceOverride: string | null;
  approvalStatus: string;
  requestedByStaffId: string | null;
  reviewedByStaffId: string | null;
  reviewNote: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BranchCatalogOverrideInsert {
  id?: string;
  branchId: string;
  catalogItemId: string;
  isIncluded?: boolean;
  isAvailable?: boolean;
  priceOverride?: string | null;
  pendingPriceOverride?: string | null;
  approvalStatus?: string;
  requestedByStaffId?: string | null;
  reviewedByStaffId?: string | null;
  reviewNote?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BranchCatalogOverrideTable: TableMeta<
  {
    id: '"id"';
    branchId: '"branchId"';
    catalogItemId: '"catalogItemId"';
    isIncluded: '"isIncluded"';
    isAvailable: '"isAvailable"';
    priceOverride: '"priceOverride"';
    pendingPriceOverride: '"pendingPriceOverride"';
    approvalStatus: '"approvalStatus"';
    requestedByStaffId: '"requestedByStaffId"';
    reviewedByStaffId: '"reviewedByStaffId"';
    reviewNote: '"reviewNote"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BranchCatalogOverrideRow,
  BranchCatalogOverrideInsert
> = {
  table: '"BranchCatalogOverride"',
  cols: {
    id: '"id"',
    branchId: '"branchId"',
    catalogItemId: '"catalogItemId"',
    isIncluded: '"isIncluded"',
    isAvailable: '"isAvailable"',
    priceOverride: '"priceOverride"',
    pendingPriceOverride: '"pendingPriceOverride"',
    approvalStatus: '"approvalStatus"',
    requestedByStaffId: '"requestedByStaffId"',
    reviewedByStaffId: '"reviewedByStaffId"',
    reviewNote: '"reviewNote"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BrandRow {
  id: string;
  name: string;
  vatNumber: string | null;
  companyHouseNumber: string | null;
  foodHygieneRating: number | null;
  defaultPrepTimeMinutes: number;
  payoutFrequency: string;
  isActiveOverride: boolean;
  createdAt: Date;
  updatedAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  handle: string;
  logoUrl: string | null;
  description: string | null;
  countryCode: string;
  currencyCode: string;
  brandType: string;
  legalEntityName: string | null;
  companyRegistrationNumber: string | null;
  enableCustomerDiscounts: boolean;
  isVatRegistered: boolean;
  billingEmail: string;
  referralPartnerCode: string | null;
  selectedGatewayCode: string;
  payoutAccountId: string | null;
  termsAcceptedVersion: string;
  termsAcceptedAt: Date;
  acceptedIp: string;
  acceptedUserAgent: string | null;
  isPayoutHeld: boolean;
  activeRiskHoldCount: number;
  recoveryPublicKey: string;
  recoveryPrivateKeyEncrypted: string;
  recoveryKeyVersion: number;
}

export interface BrandInsert {
  id?: string;
  name: string;
  vatNumber?: string | null;
  companyHouseNumber?: string | null;
  foodHygieneRating?: number | null;
  defaultPrepTimeMinutes?: number;
  payoutFrequency?: string;
  isActiveOverride?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  handle: string;
  logoUrl?: string | null;
  description?: string | null;
  countryCode: string;
  currencyCode: string;
  brandType: string;
  legalEntityName?: string | null;
  companyRegistrationNumber?: string | null;
  enableCustomerDiscounts?: boolean;
  isVatRegistered?: boolean;
  billingEmail: string;
  referralPartnerCode?: string | null;
  selectedGatewayCode: string;
  payoutAccountId?: string | null;
  termsAcceptedVersion: string;
  termsAcceptedAt: Date;
  acceptedIp: string;
  acceptedUserAgent?: string | null;
  isPayoutHeld?: boolean;
  activeRiskHoldCount?: number;
  recoveryPublicKey: string;
  recoveryPrivateKeyEncrypted: string;
  recoveryKeyVersion?: number;
}

export const BrandTable: TableMeta<
  {
    id: '"id"';
    name: '"name"';
    vatNumber: '"vatNumber"';
    companyHouseNumber: '"companyHouseNumber"';
    foodHygieneRating: '"foodHygieneRating"';
    defaultPrepTimeMinutes: '"defaultPrepTimeMinutes"';
    payoutFrequency: '"payoutFrequency"';
    isActiveOverride: '"isActiveOverride"';
    createdAt: '"createdAt"';
    updatedAt: '"updatedAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    handle: '"handle"';
    logoUrl: '"logoUrl"';
    description: '"description"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
    brandType: '"brandType"';
    legalEntityName: '"legalEntityName"';
    companyRegistrationNumber: '"companyRegistrationNumber"';
    enableCustomerDiscounts: '"enableCustomerDiscounts"';
    isVatRegistered: '"isVatRegistered"';
    billingEmail: '"billingEmail"';
    referralPartnerCode: '"referralPartnerCode"';
    selectedGatewayCode: '"selectedGatewayCode"';
    payoutAccountId: '"payoutAccountId"';
    termsAcceptedVersion: '"termsAcceptedVersion"';
    termsAcceptedAt: '"termsAcceptedAt"';
    acceptedIp: '"acceptedIp"';
    acceptedUserAgent: '"acceptedUserAgent"';
    isPayoutHeld: '"isPayoutHeld"';
    activeRiskHoldCount: '"activeRiskHoldCount"';
    recoveryPublicKey: '"recoveryPublicKey"';
    recoveryPrivateKeyEncrypted: '"recoveryPrivateKeyEncrypted"';
    recoveryKeyVersion: '"recoveryKeyVersion"';
  },
  BrandRow,
  BrandInsert
> = {
  table: '"Brand"',
  cols: {
    id: '"id"',
    name: '"name"',
    vatNumber: '"vatNumber"',
    companyHouseNumber: '"companyHouseNumber"',
    foodHygieneRating: '"foodHygieneRating"',
    defaultPrepTimeMinutes: '"defaultPrepTimeMinutes"',
    payoutFrequency: '"payoutFrequency"',
    isActiveOverride: '"isActiveOverride"',
    createdAt: '"createdAt"',
    updatedAt: '"updatedAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    handle: '"handle"',
    logoUrl: '"logoUrl"',
    description: '"description"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
    brandType: '"brandType"',
    legalEntityName: '"legalEntityName"',
    companyRegistrationNumber: '"companyRegistrationNumber"',
    enableCustomerDiscounts: '"enableCustomerDiscounts"',
    isVatRegistered: '"isVatRegistered"',
    billingEmail: '"billingEmail"',
    referralPartnerCode: '"referralPartnerCode"',
    selectedGatewayCode: '"selectedGatewayCode"',
    payoutAccountId: '"payoutAccountId"',
    termsAcceptedVersion: '"termsAcceptedVersion"',
    termsAcceptedAt: '"termsAcceptedAt"',
    acceptedIp: '"acceptedIp"',
    acceptedUserAgent: '"acceptedUserAgent"',
    isPayoutHeld: '"isPayoutHeld"',
    activeRiskHoldCount: '"activeRiskHoldCount"',
    recoveryPublicKey: '"recoveryPublicKey"',
    recoveryPrivateKeyEncrypted: '"recoveryPrivateKeyEncrypted"',
    recoveryKeyVersion: '"recoveryKeyVersion"',
  },
} as const;

export interface BrandBranchRow {
  id: string;
  brandId: string;
  name: string;
  branchKey: string;
  city: string;
  cityKey: string;
  postcodeSector: string;
  streetAddress: string;
  areaLocality: string | null;
  latitude: string | null;
  longitude: string | null;
  contactPersonName: string;
  contactPersonPhone: string;
  contactPersonEmail: string | null;
  supportsDineIn: boolean;
  supportsTakeaway: boolean;
  supportsPlatformDelivery: boolean;
  operationalStatus: string;
  statusLockedUntil: Date | null;
  statusReason: string | null;
  scheduleConfig: Record<string, unknown>;
  homePickupPrivacyMode: string;
  dropPointConfig: Record<string, unknown> | null;
  approvedTakeawayUserIds: Record<string, unknown>;
  catalogSelectionMode: string;
  averagePrepTimeMinutes: number;
  isActive: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  stateMachineCode: string;
  deliveryMode: string;
  deliveryProviderCode: string | null;
  paymentCapabilities: Record<string, unknown>;
  maxReceivableCreditLimit: string;
  county: string | null;
  servesOnline: boolean;
  allowedCidrs: string | null;
  brandType: string;
}

export interface BrandBranchInsert {
  id?: string;
  brandId: string;
  name: string;
  branchKey: string;
  city: string;
  cityKey: string;
  postcodeSector?: string;
  streetAddress: string;
  areaLocality?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  contactPersonName: string;
  contactPersonPhone: string;
  contactPersonEmail?: string | null;
  supportsDineIn?: boolean;
  supportsTakeaway?: boolean;
  supportsPlatformDelivery?: boolean;
  operationalStatus?: string;
  statusLockedUntil?: Date | null;
  statusReason?: string | null;
  scheduleConfig?: Record<string, unknown>;
  homePickupPrivacyMode?: string;
  dropPointConfig?: Record<string, unknown> | null;
  approvedTakeawayUserIds?: Record<string, unknown>;
  catalogSelectionMode?: string;
  averagePrepTimeMinutes?: number;
  isActive?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  stateMachineCode?: string;
  deliveryMode?: string;
  deliveryProviderCode?: string | null;
  paymentCapabilities?: Record<string, unknown>;
  maxReceivableCreditLimit?: string;
  county?: string | null;
  servesOnline?: boolean;
  allowedCidrs?: string | null;
  brandType: string;
}

export const BrandBranchTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    name: '"name"';
    branchKey: '"branchKey"';
    city: '"city"';
    cityKey: '"cityKey"';
    postcodeSector: '"postcodeSector"';
    streetAddress: '"streetAddress"';
    areaLocality: '"areaLocality"';
    latitude: '"latitude"';
    longitude: '"longitude"';
    contactPersonName: '"contactPersonName"';
    contactPersonPhone: '"contactPersonPhone"';
    contactPersonEmail: '"contactPersonEmail"';
    supportsDineIn: '"supportsDineIn"';
    supportsTakeaway: '"supportsTakeaway"';
    supportsPlatformDelivery: '"supportsPlatformDelivery"';
    operationalStatus: '"operationalStatus"';
    statusLockedUntil: '"statusLockedUntil"';
    statusReason: '"statusReason"';
    scheduleConfig: '"scheduleConfig"';
    homePickupPrivacyMode: '"homePickupPrivacyMode"';
    dropPointConfig: '"dropPointConfig"';
    approvedTakeawayUserIds: '"approvedTakeawayUserIds"';
    catalogSelectionMode: '"catalogSelectionMode"';
    averagePrepTimeMinutes: '"averagePrepTimeMinutes"';
    isActive: '"isActive"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    stateMachineCode: '"stateMachineCode"';
    deliveryMode: '"deliveryMode"';
    deliveryProviderCode: '"deliveryProviderCode"';
    paymentCapabilities: '"paymentCapabilities"';
    maxReceivableCreditLimit: '"maxReceivableCreditLimit"';
    county: '"county"';
    servesOnline: '"servesOnline"';
    allowedCidrs: '"allowedCidrs"';
    brandType: '"brandType"';
  },
  BrandBranchRow,
  BrandBranchInsert
> = {
  table: '"BrandBranch"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    name: '"name"',
    branchKey: '"branchKey"',
    city: '"city"',
    cityKey: '"cityKey"',
    postcodeSector: '"postcodeSector"',
    streetAddress: '"streetAddress"',
    areaLocality: '"areaLocality"',
    latitude: '"latitude"',
    longitude: '"longitude"',
    contactPersonName: '"contactPersonName"',
    contactPersonPhone: '"contactPersonPhone"',
    contactPersonEmail: '"contactPersonEmail"',
    supportsDineIn: '"supportsDineIn"',
    supportsTakeaway: '"supportsTakeaway"',
    supportsPlatformDelivery: '"supportsPlatformDelivery"',
    operationalStatus: '"operationalStatus"',
    statusLockedUntil: '"statusLockedUntil"',
    statusReason: '"statusReason"',
    scheduleConfig: '"scheduleConfig"',
    homePickupPrivacyMode: '"homePickupPrivacyMode"',
    dropPointConfig: '"dropPointConfig"',
    approvedTakeawayUserIds: '"approvedTakeawayUserIds"',
    catalogSelectionMode: '"catalogSelectionMode"',
    averagePrepTimeMinutes: '"averagePrepTimeMinutes"',
    isActive: '"isActive"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    stateMachineCode: '"stateMachineCode"',
    deliveryMode: '"deliveryMode"',
    deliveryProviderCode: '"deliveryProviderCode"',
    paymentCapabilities: '"paymentCapabilities"',
    maxReceivableCreditLimit: '"maxReceivableCreditLimit"',
    county: '"county"',
    servesOnline: '"servesOnline"',
    allowedCidrs: '"allowedCidrs"',
    brandType: '"brandType"',
  },
} as const;

export interface BrandDiscountPresetRow {
  id: string;
  brandId: string;
  branchId: string | null;
  label: string;
  discountType: string;
  discountValue: string;
  isActive: boolean;
  sortOrder: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BrandDiscountPresetInsert {
  id?: string;
  brandId: string;
  branchId?: string | null;
  label: string;
  discountType: string;
  discountValue: string;
  isActive?: boolean;
  sortOrder?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BrandDiscountPresetTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    branchId: '"branchId"';
    label: '"label"';
    discountType: '"discountType"';
    discountValue: '"discountValue"';
    isActive: '"isActive"';
    sortOrder: '"sortOrder"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BrandDiscountPresetRow,
  BrandDiscountPresetInsert
> = {
  table: '"BrandDiscountPreset"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    branchId: '"branchId"',
    label: '"label"',
    discountType: '"discountType"',
    discountValue: '"discountValue"',
    isActive: '"isActive"',
    sortOrder: '"sortOrder"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BrandLayoutRow {
  id: string;
  brandId: string;
  templateId: string;
  primaryColor: string;
  bannerUrl: string | null;
  customConfig: Record<string, unknown>;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  galleryImages: Record<string, unknown>;
}

export interface BrandLayoutInsert {
  id?: string;
  brandId: string;
  templateId: string;
  primaryColor?: string;
  bannerUrl?: string | null;
  customConfig?: Record<string, unknown>;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  galleryImages?: Record<string, unknown>;
}

export const BrandLayoutTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    templateId: '"templateId"';
    primaryColor: '"primaryColor"';
    bannerUrl: '"bannerUrl"';
    customConfig: '"customConfig"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    galleryImages: '"galleryImages"';
  },
  BrandLayoutRow,
  BrandLayoutInsert
> = {
  table: '"BrandLayout"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    templateId: '"templateId"',
    primaryColor: '"primaryColor"',
    bannerUrl: '"bannerUrl"',
    customConfig: '"customConfig"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    galleryImages: '"galleryImages"',
  },
} as const;

export interface BrandPaymentCardRow {
  id: string;
  brandId: string;
  gatewayCode: string;
  gatewayCustomerId: string;
  paymentMethodToken: string;
  cardFingerprint: string | null;
  cardBrand: string;
  last4: string;
  expiryMonth: number;
  expiryYear: number;
  holderName: string;
  billingPostcode: string | null;
  billingCountryCode: string;
  isPrimary: boolean;
  status: string;
  lastChargedAt: Date | null;
  lastFailureCode: string | null;
  consecutiveFailures: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BrandPaymentCardInsert {
  id?: string;
  brandId: string;
  gatewayCode: string;
  gatewayCustomerId: string;
  paymentMethodToken: string;
  cardFingerprint?: string | null;
  cardBrand: string;
  last4: string;
  expiryMonth: number;
  expiryYear: number;
  holderName: string;
  billingPostcode?: string | null;
  billingCountryCode: string;
  isPrimary?: boolean;
  status?: string;
  lastChargedAt?: Date | null;
  lastFailureCode?: string | null;
  consecutiveFailures?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BrandPaymentCardTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    gatewayCode: '"gatewayCode"';
    gatewayCustomerId: '"gatewayCustomerId"';
    paymentMethodToken: '"paymentMethodToken"';
    cardFingerprint: '"cardFingerprint"';
    cardBrand: '"cardBrand"';
    last4: '"last4"';
    expiryMonth: '"expiryMonth"';
    expiryYear: '"expiryYear"';
    holderName: '"holderName"';
    billingPostcode: '"billingPostcode"';
    billingCountryCode: '"billingCountryCode"';
    isPrimary: '"isPrimary"';
    status: '"status"';
    lastChargedAt: '"lastChargedAt"';
    lastFailureCode: '"lastFailureCode"';
    consecutiveFailures: '"consecutiveFailures"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BrandPaymentCardRow,
  BrandPaymentCardInsert
> = {
  table: '"BrandPaymentCard"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    gatewayCode: '"gatewayCode"',
    gatewayCustomerId: '"gatewayCustomerId"',
    paymentMethodToken: '"paymentMethodToken"',
    cardFingerprint: '"cardFingerprint"',
    cardBrand: '"cardBrand"',
    last4: '"last4"',
    expiryMonth: '"expiryMonth"',
    expiryYear: '"expiryYear"',
    holderName: '"holderName"',
    billingPostcode: '"billingPostcode"',
    billingCountryCode: '"billingCountryCode"',
    isPrimary: '"isPrimary"',
    status: '"status"',
    lastChargedAt: '"lastChargedAt"',
    lastFailureCode: '"lastFailureCode"',
    consecutiveFailures: '"consecutiveFailures"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BrandRiskHoldRow {
  id: string;
  brandId: string;
  caseReference: string;
  caseCategory: string;
  severity: string;
  holdScope: string;
  status: string;
  title: string;
  merchantVisibleReason: string;
  internalInvestigationNotes: string | null;
  heldAmountAtStart: string;
  currencyCode: string;
  holdStartedAt: Date;
  holdExpiresAt: Date;
  nextReviewAt: Date | null;
  placedByUserId: string;
  assignedComplianceUserId: string | null;
  resolvedAt: Date | null;
  resolvedByUserId: string | null;
  resolutionOutcome: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BrandRiskHoldInsert {
  id?: string;
  brandId: string;
  caseReference: string;
  caseCategory: string;
  severity: string;
  holdScope: string;
  status?: string;
  title: string;
  merchantVisibleReason: string;
  internalInvestigationNotes?: string | null;
  heldAmountAtStart?: string;
  currencyCode: string;
  holdStartedAt: Date;
  holdExpiresAt: Date;
  nextReviewAt?: Date | null;
  placedByUserId: string;
  assignedComplianceUserId?: string | null;
  resolvedAt?: Date | null;
  resolvedByUserId?: string | null;
  resolutionOutcome?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BrandRiskHoldTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    caseReference: '"caseReference"';
    caseCategory: '"caseCategory"';
    severity: '"severity"';
    holdScope: '"holdScope"';
    status: '"status"';
    title: '"title"';
    merchantVisibleReason: '"merchantVisibleReason"';
    internalInvestigationNotes: '"internalInvestigationNotes"';
    heldAmountAtStart: '"heldAmountAtStart"';
    currencyCode: '"currencyCode"';
    holdStartedAt: '"holdStartedAt"';
    holdExpiresAt: '"holdExpiresAt"';
    nextReviewAt: '"nextReviewAt"';
    placedByUserId: '"placedByUserId"';
    assignedComplianceUserId: '"assignedComplianceUserId"';
    resolvedAt: '"resolvedAt"';
    resolvedByUserId: '"resolvedByUserId"';
    resolutionOutcome: '"resolutionOutcome"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BrandRiskHoldRow,
  BrandRiskHoldInsert
> = {
  table: '"BrandRiskHold"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    caseReference: '"caseReference"',
    caseCategory: '"caseCategory"',
    severity: '"severity"',
    holdScope: '"holdScope"',
    status: '"status"',
    title: '"title"',
    merchantVisibleReason: '"merchantVisibleReason"',
    internalInvestigationNotes: '"internalInvestigationNotes"',
    heldAmountAtStart: '"heldAmountAtStart"',
    currencyCode: '"currencyCode"',
    holdStartedAt: '"holdStartedAt"',
    holdExpiresAt: '"holdExpiresAt"',
    nextReviewAt: '"nextReviewAt"',
    placedByUserId: '"placedByUserId"',
    assignedComplianceUserId: '"assignedComplianceUserId"',
    resolvedAt: '"resolvedAt"',
    resolvedByUserId: '"resolvedByUserId"',
    resolutionOutcome: '"resolutionOutcome"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BrandStaffRow {
  id: string;
  brandId: string;
  email: string | null;
  passwordHash: string;
  fullName: string;
  createdAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  roleId: string | null;
  username: string | null;
  primaryPhone: string | null;
  phoneVerified: boolean;
  staffCode: string | null;
  pinHash: string | null;
  preferredName: string | null;
  secondaryPhone: string | null;
  whatsappNumber: string | null;
  primaryAddress: string | null;
  secondaryAddress: string | null;
  designation: string | null;
  avatarUrl: string | null;
  idProofName1: string | null;
  idProofValue1: string | null;
  idProofName2: string | null;
  idProofValue2: string | null;
  idProofName3: string | null;
  idProofValue3: string | null;
  idProofName4: string | null;
  idProofValue4: string | null;
  idProofName5: string | null;
  idProofValue5: string | null;
  suspendedAt: Date | null;
  suspendedBy: string | null;
  suspensionReason: string | null;
}

export interface BrandStaffInsert {
  id?: string;
  brandId: string;
  email?: string | null;
  passwordHash: string;
  fullName: string;
  createdAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  roleId?: string | null;
  username?: string | null;
  primaryPhone?: string | null;
  phoneVerified?: boolean;
  staffCode?: string | null;
  pinHash?: string | null;
  preferredName?: string | null;
  secondaryPhone?: string | null;
  whatsappNumber?: string | null;
  primaryAddress?: string | null;
  secondaryAddress?: string | null;
  designation?: string | null;
  avatarUrl?: string | null;
  idProofName1?: string | null;
  idProofValue1?: string | null;
  idProofName2?: string | null;
  idProofValue2?: string | null;
  idProofName3?: string | null;
  idProofValue3?: string | null;
  idProofName4?: string | null;
  idProofValue4?: string | null;
  idProofName5?: string | null;
  idProofValue5?: string | null;
  suspendedAt?: Date | null;
  suspendedBy?: string | null;
  suspensionReason?: string | null;
}

export const BrandStaffTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    email: '"email"';
    passwordHash: '"passwordHash"';
    fullName: '"fullName"';
    createdAt: '"createdAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    roleId: '"roleId"';
    username: '"username"';
    primaryPhone: '"primaryPhone"';
    phoneVerified: '"phoneVerified"';
    staffCode: '"staffCode"';
    pinHash: '"pinHash"';
    preferredName: '"preferredName"';
    secondaryPhone: '"secondaryPhone"';
    whatsappNumber: '"whatsappNumber"';
    primaryAddress: '"primaryAddress"';
    secondaryAddress: '"secondaryAddress"';
    designation: '"designation"';
    avatarUrl: '"avatarUrl"';
    idProofName1: '"idProofName1"';
    idProofValue1: '"idProofValue1"';
    idProofName2: '"idProofName2"';
    idProofValue2: '"idProofValue2"';
    idProofName3: '"idProofName3"';
    idProofValue3: '"idProofValue3"';
    idProofName4: '"idProofName4"';
    idProofValue4: '"idProofValue4"';
    idProofName5: '"idProofName5"';
    idProofValue5: '"idProofValue5"';
    suspendedAt: '"suspendedAt"';
    suspendedBy: '"suspendedBy"';
    suspensionReason: '"suspensionReason"';
  },
  BrandStaffRow,
  BrandStaffInsert
> = {
  table: '"BrandStaff"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    email: '"email"',
    passwordHash: '"passwordHash"',
    fullName: '"fullName"',
    createdAt: '"createdAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    roleId: '"roleId"',
    username: '"username"',
    primaryPhone: '"primaryPhone"',
    phoneVerified: '"phoneVerified"',
    staffCode: '"staffCode"',
    pinHash: '"pinHash"',
    preferredName: '"preferredName"',
    secondaryPhone: '"secondaryPhone"',
    whatsappNumber: '"whatsappNumber"',
    primaryAddress: '"primaryAddress"',
    secondaryAddress: '"secondaryAddress"',
    designation: '"designation"',
    avatarUrl: '"avatarUrl"',
    idProofName1: '"idProofName1"',
    idProofValue1: '"idProofValue1"',
    idProofName2: '"idProofName2"',
    idProofValue2: '"idProofValue2"',
    idProofName3: '"idProofName3"',
    idProofValue3: '"idProofValue3"',
    idProofName4: '"idProofName4"',
    idProofValue4: '"idProofValue4"',
    idProofName5: '"idProofName5"',
    idProofValue5: '"idProofValue5"',
    suspendedAt: '"suspendedAt"',
    suspendedBy: '"suspendedBy"',
    suspensionReason: '"suspensionReason"',
  },
} as const;

export interface BrandSubscriptionRow {
  id: string;
  brandId: string;
  planId: string;
  planCode: string;
  countryCode: string;
  currencyCode: string;
  brandType: string;
  billingCycle: string;
  lockedMonthlyBaseFee: string;
  lockedCommissionRatePercent: string;
  lockedFreeTurnoverShieldAmount: string;
  settledTurnoverUsed: string;
  lockedDiscountPercent: string;
  promoEndsAt: Date | null;
  commitmentEndsAt: Date;
  subscriptionStatus: string;
  noticeEffectiveAt: Date | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BrandSubscriptionInsert {
  id?: string;
  brandId: string;
  planId: string;
  planCode: string;
  countryCode: string;
  currencyCode: string;
  brandType: string;
  billingCycle: string;
  lockedMonthlyBaseFee: string;
  lockedCommissionRatePercent: string;
  lockedFreeTurnoverShieldAmount: string;
  settledTurnoverUsed?: string;
  lockedDiscountPercent?: string;
  promoEndsAt?: Date | null;
  commitmentEndsAt: Date;
  subscriptionStatus?: string;
  noticeEffectiveAt?: Date | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BrandSubscriptionTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    planId: '"planId"';
    planCode: '"planCode"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
    brandType: '"brandType"';
    billingCycle: '"billingCycle"';
    lockedMonthlyBaseFee: '"lockedMonthlyBaseFee"';
    lockedCommissionRatePercent: '"lockedCommissionRatePercent"';
    lockedFreeTurnoverShieldAmount: '"lockedFreeTurnoverShieldAmount"';
    settledTurnoverUsed: '"settledTurnoverUsed"';
    lockedDiscountPercent: '"lockedDiscountPercent"';
    promoEndsAt: '"promoEndsAt"';
    commitmentEndsAt: '"commitmentEndsAt"';
    subscriptionStatus: '"subscriptionStatus"';
    noticeEffectiveAt: '"noticeEffectiveAt"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BrandSubscriptionRow,
  BrandSubscriptionInsert
> = {
  table: '"BrandSubscription"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    planId: '"planId"',
    planCode: '"planCode"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
    brandType: '"brandType"',
    billingCycle: '"billingCycle"',
    lockedMonthlyBaseFee: '"lockedMonthlyBaseFee"',
    lockedCommissionRatePercent: '"lockedCommissionRatePercent"',
    lockedFreeTurnoverShieldAmount: '"lockedFreeTurnoverShieldAmount"',
    settledTurnoverUsed: '"settledTurnoverUsed"',
    lockedDiscountPercent: '"lockedDiscountPercent"',
    promoEndsAt: '"promoEndsAt"',
    commitmentEndsAt: '"commitmentEndsAt"',
    subscriptionStatus: '"subscriptionStatus"',
    noticeEffectiveAt: '"noticeEffectiveAt"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface BrandSubscriptionAddonRow {
  id: string;
  subscriptionId: string;
  moduleKey: string;
  lockedMonthlyFee: string;
  lockedPerOrderFee: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface BrandSubscriptionAddonInsert {
  id?: string;
  subscriptionId: string;
  moduleKey: string;
  lockedMonthlyFee: string;
  lockedPerOrderFee?: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const BrandSubscriptionAddonTable: TableMeta<
  {
    id: '"id"';
    subscriptionId: '"subscriptionId"';
    moduleKey: '"moduleKey"';
    lockedMonthlyFee: '"lockedMonthlyFee"';
    lockedPerOrderFee: '"lockedPerOrderFee"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  BrandSubscriptionAddonRow,
  BrandSubscriptionAddonInsert
> = {
  table: '"BrandSubscriptionAddon"',
  cols: {
    id: '"id"',
    subscriptionId: '"subscriptionId"',
    moduleKey: '"moduleKey"',
    lockedMonthlyFee: '"lockedMonthlyFee"',
    lockedPerOrderFee: '"lockedPerOrderFee"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface CatalogBranchProjectionRow {
  id: string;
  branchId: string;
  brandId: string;
  brandName: string;
  branchName: string;
  postcodeSector: string;
  catalogSelectionMode: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  countryCode: string;
  currencyCode: string;
}

export interface CatalogBranchProjectionInsert {
  id?: string;
  branchId: string;
  brandId: string;
  brandName: string;
  branchName: string;
  postcodeSector?: string;
  catalogSelectionMode?: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  countryCode: string;
  currencyCode: string;
}

export const CatalogBranchProjectionTable: TableMeta<
  {
    id: '"id"';
    branchId: '"branchId"';
    brandId: '"brandId"';
    brandName: '"brandName"';
    branchName: '"branchName"';
    postcodeSector: '"postcodeSector"';
    catalogSelectionMode: '"catalogSelectionMode"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
  },
  CatalogBranchProjectionRow,
  CatalogBranchProjectionInsert
> = {
  table: '"CatalogBranchProjection"',
  cols: {
    id: '"id"',
    branchId: '"branchId"',
    brandId: '"brandId"',
    brandName: '"brandName"',
    branchName: '"branchName"',
    postcodeSector: '"postcodeSector"',
    catalogSelectionMode: '"catalogSelectionMode"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
  },
} as const;

export interface CatalogItemRow {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  basePrice: string;
  vatRate: string;
  allergenFlags: string[] | null;
  kdsTarget: string;
  imageUrl: string | null;
  isActive: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  branchId: string | null;
  ingredientTags: string[];
}

export interface CatalogItemInsert {
  id?: string;
  categoryId: string;
  name: string;
  description?: string | null;
  basePrice?: string;
  vatRate?: string;
  allergenFlags?: string[] | null;
  kdsTarget?: string;
  imageUrl?: string | null;
  isActive?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  branchId?: string | null;
  ingredientTags?: string[];
}

export const CatalogItemTable: TableMeta<
  {
    id: '"id"';
    categoryId: '"categoryId"';
    name: '"name"';
    description: '"description"';
    basePrice: '"basePrice"';
    vatRate: '"vatRate"';
    allergenFlags: '"allergenFlags"';
    kdsTarget: '"kdsTarget"';
    imageUrl: '"imageUrl"';
    isActive: '"isActive"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    branchId: '"branchId"';
    ingredientTags: '"ingredientTags"';
  },
  CatalogItemRow,
  CatalogItemInsert
> = {
  table: '"CatalogItem"',
  cols: {
    id: '"id"',
    categoryId: '"categoryId"',
    name: '"name"',
    description: '"description"',
    basePrice: '"basePrice"',
    vatRate: '"vatRate"',
    allergenFlags: '"allergenFlags"',
    kdsTarget: '"kdsTarget"',
    imageUrl: '"imageUrl"',
    isActive: '"isActive"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    branchId: '"branchId"',
    ingredientTags: '"ingredientTags"',
  },
} as const;

export interface CatalogSnapshotRow {
  id: string;
  versionHash: string;
  serializedMenu: Record<string, unknown>;
  updatedAt: Date;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  branchId: string;
}

export interface CatalogSnapshotInsert {
  id?: string;
  versionHash: string;
  serializedMenu: Record<string, unknown>;
  updatedAt?: Date;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  branchId: string;
}

export const CatalogSnapshotTable: TableMeta<
  {
    id: '"id"';
    versionHash: '"versionHash"';
    serializedMenu: '"serializedMenu"';
    updatedAt: '"updatedAt"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    branchId: '"branchId"';
  },
  CatalogSnapshotRow,
  CatalogSnapshotInsert
> = {
  table: '"CatalogSnapshot"',
  cols: {
    id: '"id"',
    versionHash: '"versionHash"',
    serializedMenu: '"serializedMenu"',
    updatedAt: '"updatedAt"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    branchId: '"branchId"',
  },
} as const;

export interface CategoryRow {
  id: string;
  brandId: string;
  name: string;
  sortWeight: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface CategoryInsert {
  id?: string;
  brandId: string;
  name: string;
  sortWeight?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const CategoryTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    name: '"name"';
    sortWeight: '"sortWeight"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  CategoryRow,
  CategoryInsert
> = {
  table: '"Category"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    name: '"name"',
    sortWeight: '"sortWeight"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface CustomerAddressRow {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  city: string;
  county: string | null;
  postcodeSector: string;
  streetAddress: string;
  isDefault: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface CustomerAddressInsert {
  id?: string;
  userId: string;
  label: string;
  recipientName: string;
  city: string;
  county?: string | null;
  postcodeSector: string;
  streetAddress: string;
  isDefault?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const CustomerAddressTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    label: '"label"';
    recipientName: '"recipientName"';
    city: '"city"';
    county: '"county"';
    postcodeSector: '"postcodeSector"';
    streetAddress: '"streetAddress"';
    isDefault: '"isDefault"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  CustomerAddressRow,
  CustomerAddressInsert
> = {
  table: '"CustomerAddress"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    label: '"label"',
    recipientName: '"recipientName"',
    city: '"city"',
    county: '"county"',
    postcodeSector: '"postcodeSector"',
    streetAddress: '"streetAddress"',
    isDefault: '"isDefault"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface CustomerFavoriteRow {
  id: string;
  userId: string;
  targetType: string;
  targetId: string;
  titleSnapshot: string;
  subtitleSnapshot: string | null;
  imageUrlSnapshot: string | null;
  brandHandle: string | null;
  branchId: string | null;
  cityKey: string | null;
  branchKey: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface CustomerFavoriteInsert {
  id?: string;
  userId: string;
  targetType: string;
  targetId: string;
  titleSnapshot: string;
  subtitleSnapshot?: string | null;
  imageUrlSnapshot?: string | null;
  brandHandle?: string | null;
  branchId?: string | null;
  cityKey?: string | null;
  branchKey?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const CustomerFavoriteTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    targetType: '"targetType"';
    targetId: '"targetId"';
    titleSnapshot: '"titleSnapshot"';
    subtitleSnapshot: '"subtitleSnapshot"';
    imageUrlSnapshot: '"imageUrlSnapshot"';
    brandHandle: '"brandHandle"';
    branchId: '"branchId"';
    cityKey: '"cityKey"';
    branchKey: '"branchKey"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  CustomerFavoriteRow,
  CustomerFavoriteInsert
> = {
  table: '"CustomerFavorite"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    targetType: '"targetType"',
    targetId: '"targetId"',
    titleSnapshot: '"titleSnapshot"',
    subtitleSnapshot: '"subtitleSnapshot"',
    imageUrlSnapshot: '"imageUrlSnapshot"',
    brandHandle: '"brandHandle"',
    branchId: '"branchId"',
    cityKey: '"cityKey"',
    branchKey: '"branchKey"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface CustomerSavedSearchRow {
  id: string;
  userId: string;
  searchType: string;
  queryText: string;
  city: string | null;
  county: string | null;
  postcodeSector: string | null;
  tag: string | null;
  lastUsedAt: Date;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface CustomerSavedSearchInsert {
  id?: string;
  userId: string;
  searchType: string;
  queryText: string;
  city?: string | null;
  county?: string | null;
  postcodeSector?: string | null;
  tag?: string | null;
  lastUsedAt?: Date;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const CustomerSavedSearchTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    searchType: '"searchType"';
    queryText: '"queryText"';
    city: '"city"';
    county: '"county"';
    postcodeSector: '"postcodeSector"';
    tag: '"tag"';
    lastUsedAt: '"lastUsedAt"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  CustomerSavedSearchRow,
  CustomerSavedSearchInsert
> = {
  table: '"CustomerSavedSearch"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    searchType: '"searchType"',
    queryText: '"queryText"',
    city: '"city"',
    county: '"county"',
    postcodeSector: '"postcodeSector"',
    tag: '"tag"',
    lastUsedAt: '"lastUsedAt"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface DeviceProvisioningRequestRow {
  id: string;
  brandId: string;
  branchId: string;
  requestedByStaffId: string;
  quantity: number;
  terminalMode: string;
  hardwareNotes: string | null;
  shippingAddress: string;
  status: string;
  fulfilledByPlatformUserId: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface DeviceProvisioningRequestInsert {
  id?: string;
  brandId: string;
  branchId: string;
  requestedByStaffId: string;
  quantity?: number;
  terminalMode?: string;
  hardwareNotes?: string | null;
  shippingAddress: string;
  status?: string;
  fulfilledByPlatformUserId?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const DeviceProvisioningRequestTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    branchId: '"branchId"';
    requestedByStaffId: '"requestedByStaffId"';
    quantity: '"quantity"';
    terminalMode: '"terminalMode"';
    hardwareNotes: '"hardwareNotes"';
    shippingAddress: '"shippingAddress"';
    status: '"status"';
    fulfilledByPlatformUserId: '"fulfilledByPlatformUserId"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  DeviceProvisioningRequestRow,
  DeviceProvisioningRequestInsert
> = {
  table: '"DeviceProvisioningRequest"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    branchId: '"branchId"',
    requestedByStaffId: '"requestedByStaffId"',
    quantity: '"quantity"',
    terminalMode: '"terminalMode"',
    hardwareNotes: '"hardwareNotes"',
    shippingAddress: '"shippingAddress"',
    status: '"status"',
    fulfilledByPlatformUserId: '"fulfilledByPlatformUserId"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface DiningTableRow {
  id: string;
  tableNumber: string;
  zoneName: string;
  seatCapacity: number;
  activeQrSessionToken: string | null;
  isOccupied: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  branchId: string;
}

export interface DiningTableInsert {
  id?: string;
  tableNumber: string;
  zoneName?: string;
  seatCapacity?: number;
  activeQrSessionToken?: string | null;
  isOccupied?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  branchId: string;
}

export const DiningTableTable: TableMeta<
  {
    id: '"id"';
    tableNumber: '"tableNumber"';
    zoneName: '"zoneName"';
    seatCapacity: '"seatCapacity"';
    activeQrSessionToken: '"activeQrSessionToken"';
    isOccupied: '"isOccupied"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    branchId: '"branchId"';
  },
  DiningTableRow,
  DiningTableInsert
> = {
  table: '"DiningTable"',
  cols: {
    id: '"id"',
    tableNumber: '"tableNumber"',
    zoneName: '"zoneName"',
    seatCapacity: '"seatCapacity"',
    activeQrSessionToken: '"activeQrSessionToken"',
    isOccupied: '"isOccupied"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    branchId: '"branchId"',
  },
} as const;

export interface DomainEventStoreRow {
  id: string;
  aggregateId: string;
  aggregateType: string;
  version: number;
  eventType: string;
  payload: Record<string, unknown>;
  metadata: Record<string, unknown>;
  occurredAt: Date;
  createdBy: string | null;
}

export interface DomainEventStoreInsert {
  id?: string;
  aggregateId: string;
  aggregateType: string;
  version: number;
  eventType: string;
  payload: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
  createdBy?: string | null;
}

export const DomainEventStoreTable: TableMeta<
  {
    id: '"id"';
    aggregateId: '"aggregateId"';
    aggregateType: '"aggregateType"';
    version: '"version"';
    eventType: '"eventType"';
    payload: '"payload"';
    metadata: '"metadata"';
    occurredAt: '"occurredAt"';
    createdBy: '"createdBy"';
  },
  DomainEventStoreRow,
  DomainEventStoreInsert
> = {
  table: '"DomainEventStore"',
  cols: {
    id: '"id"',
    aggregateId: '"aggregateId"',
    aggregateType: '"aggregateType"',
    version: '"version"',
    eventType: '"eventType"',
    payload: '"payload"',
    metadata: '"metadata"',
    occurredAt: '"occurredAt"',
    createdBy: '"createdBy"',
  },
} as const;

export interface DriverProfileRow {
  id: string;
  userId: string;
  licenseNo: string;
  vehicleType: string;
  isAvailable: boolean;
  activePostcodeSectors: string[] | null;
  currentLat: string | null;
  currentLng: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface DriverProfileInsert {
  id?: string;
  userId: string;
  licenseNo: string;
  vehicleType: string;
  isAvailable?: boolean;
  activePostcodeSectors?: string[] | null;
  currentLat?: string | null;
  currentLng?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const DriverProfileTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    licenseNo: '"licenseNo"';
    vehicleType: '"vehicleType"';
    isAvailable: '"isAvailable"';
    activePostcodeSectors: '"activePostcodeSectors"';
    currentLat: '"currentLat"';
    currentLng: '"currentLng"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  DriverProfileRow,
  DriverProfileInsert
> = {
  table: '"DriverProfile"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    licenseNo: '"licenseNo"',
    vehicleType: '"vehicleType"',
    isAvailable: '"isAvailable"',
    activePostcodeSectors: '"activePostcodeSectors"',
    currentLat: '"currentLat"',
    currentLng: '"currentLng"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface FinancialLedgerRow {
  id: string;
  orderId: string;
  entityName: string;
  creditAmount: string;
  debitAmount: string;
  description: string | null;
  createdAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  brandId: string | null;
  settlementId: string | null;
  accountCode: string;
}

export interface FinancialLedgerInsert {
  id?: string;
  orderId: string;
  entityName: string;
  creditAmount?: string;
  debitAmount?: string;
  description?: string | null;
  createdAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  brandId?: string | null;
  settlementId?: string | null;
  accountCode?: string;
}

export const FinancialLedgerTable: TableMeta<
  {
    id: '"id"';
    orderId: '"orderId"';
    entityName: '"entityName"';
    creditAmount: '"creditAmount"';
    debitAmount: '"debitAmount"';
    description: '"description"';
    createdAt: '"createdAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    brandId: '"brandId"';
    settlementId: '"settlementId"';
    accountCode: '"accountCode"';
  },
  FinancialLedgerRow,
  FinancialLedgerInsert
> = {
  table: '"FinancialLedger"',
  cols: {
    id: '"id"',
    orderId: '"orderId"',
    entityName: '"entityName"',
    creditAmount: '"creditAmount"',
    debitAmount: '"debitAmount"',
    description: '"description"',
    createdAt: '"createdAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    brandId: '"brandId"',
    settlementId: '"settlementId"',
    accountCode: '"accountCode"',
  },
} as const;

export interface ItemModifierRow {
  id: string;
  catalogItemId: string;
  name: string;
  extraPrice: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface ItemModifierInsert {
  id?: string;
  catalogItemId: string;
  name: string;
  extraPrice?: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const ItemModifierTable: TableMeta<
  {
    id: '"id"';
    catalogItemId: '"catalogItemId"';
    name: '"name"';
    extraPrice: '"extraPrice"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  ItemModifierRow,
  ItemModifierInsert
> = {
  table: '"ItemModifier"',
  cols: {
    id: '"id"',
    catalogItemId: '"catalogItemId"',
    name: '"name"',
    extraPrice: '"extraPrice"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface LoyaltyLedgerRow {
  id: string;
  userId: string;
  orderId: string | null;
  txType: string;
  pointsDelta: number;
  createdAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  branchId: string | null;
  holderType: string;
  holderId: string | null;
  issuerScope: string;
  issuerBrandId: string | null;
  sourceType: string;
  status: string;
  maturesAt: Date | null;
  expiresAt: Date | null;
  referenceEntryId: string | null;
  auditReason: string | null;
}

export interface LoyaltyLedgerInsert {
  id?: string;
  userId: string;
  orderId?: string | null;
  txType: string;
  pointsDelta: number;
  createdAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  branchId?: string | null;
  holderType?: string;
  holderId?: string | null;
  issuerScope?: string;
  issuerBrandId?: string | null;
  sourceType?: string;
  status?: string;
  maturesAt?: Date | null;
  expiresAt?: Date | null;
  referenceEntryId?: string | null;
  auditReason?: string | null;
}

export const LoyaltyLedgerTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    orderId: '"orderId"';
    txType: '"txType"';
    pointsDelta: '"pointsDelta"';
    createdAt: '"createdAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    branchId: '"branchId"';
    holderType: '"holderType"';
    holderId: '"holderId"';
    issuerScope: '"issuerScope"';
    issuerBrandId: '"issuerBrandId"';
    sourceType: '"sourceType"';
    status: '"status"';
    maturesAt: '"maturesAt"';
    expiresAt: '"expiresAt"';
    referenceEntryId: '"referenceEntryId"';
    auditReason: '"auditReason"';
  },
  LoyaltyLedgerRow,
  LoyaltyLedgerInsert
> = {
  table: '"LoyaltyLedger"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    orderId: '"orderId"',
    txType: '"txType"',
    pointsDelta: '"pointsDelta"',
    createdAt: '"createdAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    branchId: '"branchId"',
    holderType: '"holderType"',
    holderId: '"holderId"',
    issuerScope: '"issuerScope"',
    issuerBrandId: '"issuerBrandId"',
    sourceType: '"sourceType"',
    status: '"status"',
    maturesAt: '"maturesAt"',
    expiresAt: '"expiresAt"',
    referenceEntryId: '"referenceEntryId"',
    auditReason: '"auditReason"',
  },
} as const;

export interface LoyaltyProgramPolicyRow {
  id: string;
  issuerScope: string;
  brandId: string | null;
  status: string;
  maturationDays: number;
  expiryDays: number;
  freezeExpiry: boolean;
  pointsPerCurrencyUnit: string;
  currencyPerPoint: string;
  statusReason: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface LoyaltyProgramPolicyInsert {
  id?: string;
  issuerScope: string;
  brandId?: string | null;
  status?: string;
  maturationDays?: number;
  expiryDays?: number;
  freezeExpiry?: boolean;
  pointsPerCurrencyUnit?: string;
  currencyPerPoint?: string;
  statusReason?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const LoyaltyProgramPolicyTable: TableMeta<
  {
    id: '"id"';
    issuerScope: '"issuerScope"';
    brandId: '"brandId"';
    status: '"status"';
    maturationDays: '"maturationDays"';
    expiryDays: '"expiryDays"';
    freezeExpiry: '"freezeExpiry"';
    pointsPerCurrencyUnit: '"pointsPerCurrencyUnit"';
    currencyPerPoint: '"currencyPerPoint"';
    statusReason: '"statusReason"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  LoyaltyProgramPolicyRow,
  LoyaltyProgramPolicyInsert
> = {
  table: '"LoyaltyProgramPolicy"',
  cols: {
    id: '"id"',
    issuerScope: '"issuerScope"',
    brandId: '"brandId"',
    status: '"status"',
    maturationDays: '"maturationDays"',
    expiryDays: '"expiryDays"',
    freezeExpiry: '"freezeExpiry"',
    pointsPerCurrencyUnit: '"pointsPerCurrencyUnit"',
    currencyPerPoint: '"currencyPerPoint"',
    statusReason: '"statusReason"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface MerchantSettlementRow {
  id: string;
  brandId: string;
  periodStart: Date;
  periodEnd: Date;
  grossOnlinePayable: string;
  cashCommissionReceivable: string;
  loyaltyFeeOffset: string;
  commissionVat: string;
  netPayout: string;
  status: string;
  payoutReference: string | null;
  paidAt: Date | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface MerchantSettlementInsert {
  id?: string;
  brandId: string;
  periodStart: Date;
  periodEnd: Date;
  grossOnlinePayable?: string;
  cashCommissionReceivable?: string;
  loyaltyFeeOffset?: string;
  commissionVat?: string;
  netPayout?: string;
  status?: string;
  payoutReference?: string | null;
  paidAt?: Date | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const MerchantSettlementTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    periodStart: '"periodStart"';
    periodEnd: '"periodEnd"';
    grossOnlinePayable: '"grossOnlinePayable"';
    cashCommissionReceivable: '"cashCommissionReceivable"';
    loyaltyFeeOffset: '"loyaltyFeeOffset"';
    commissionVat: '"commissionVat"';
    netPayout: '"netPayout"';
    status: '"status"';
    payoutReference: '"payoutReference"';
    paidAt: '"paidAt"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  MerchantSettlementRow,
  MerchantSettlementInsert
> = {
  table: '"MerchantSettlement"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    periodStart: '"periodStart"',
    periodEnd: '"periodEnd"',
    grossOnlinePayable: '"grossOnlinePayable"',
    cashCommissionReceivable: '"cashCommissionReceivable"',
    loyaltyFeeOffset: '"loyaltyFeeOffset"',
    commissionVat: '"commissionVat"',
    netPayout: '"netPayout"',
    status: '"status"',
    payoutReference: '"payoutReference"',
    paidAt: '"paidAt"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface OrderRow {
  id: string;
  customerId: string | null;
  driverId: string | null;
  orderSource: string;
  paymentMethod: string;
  subtotal: string;
  vatTotal: string;
  deliveryFee: string;
  tipAmount: string;
  totalAmount: string;
  createdAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  branchId: string;
  status: string;
  stateMachineCode: string;
  idempotencyKey: string | null;
  posTerminalId: string | null;
  posReceiptNumber: string | null;
  occurredAt: Date;
  syncedAt: Date | null;
  loyaltyPointsHeld: number;
  loyaltyWalletScope: string | null;
  loyaltyDiscount: string;
  allowLoyaltyEarn: boolean;
  allowLoyaltyRedeem: boolean;
  deliveryProviderCode: string | null;
  externalDeliveryId: string | null;
  providerPayloadSnapshot: Record<string, unknown> | null;
  currencyCode: string;
}

export interface OrderInsert {
  id?: string;
  customerId?: string | null;
  driverId?: string | null;
  orderSource?: string;
  paymentMethod?: string;
  subtotal: string;
  vatTotal?: string;
  deliveryFee?: string;
  tipAmount?: string;
  totalAmount: string;
  createdAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  branchId: string;
  status?: string;
  stateMachineCode?: string;
  idempotencyKey?: string | null;
  posTerminalId?: string | null;
  posReceiptNumber?: string | null;
  occurredAt?: Date;
  syncedAt?: Date | null;
  loyaltyPointsHeld?: number;
  loyaltyWalletScope?: string | null;
  loyaltyDiscount?: string;
  allowLoyaltyEarn?: boolean;
  allowLoyaltyRedeem?: boolean;
  deliveryProviderCode?: string | null;
  externalDeliveryId?: string | null;
  providerPayloadSnapshot?: Record<string, unknown> | null;
  currencyCode: string;
}

export const OrderTable: TableMeta<
  {
    id: '"id"';
    customerId: '"customerId"';
    driverId: '"driverId"';
    orderSource: '"orderSource"';
    paymentMethod: '"paymentMethod"';
    subtotal: '"subtotal"';
    vatTotal: '"vatTotal"';
    deliveryFee: '"deliveryFee"';
    tipAmount: '"tipAmount"';
    totalAmount: '"totalAmount"';
    createdAt: '"createdAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    branchId: '"branchId"';
    status: '"status"';
    stateMachineCode: '"stateMachineCode"';
    idempotencyKey: '"idempotencyKey"';
    posTerminalId: '"posTerminalId"';
    posReceiptNumber: '"posReceiptNumber"';
    occurredAt: '"occurredAt"';
    syncedAt: '"syncedAt"';
    loyaltyPointsHeld: '"loyaltyPointsHeld"';
    loyaltyWalletScope: '"loyaltyWalletScope"';
    loyaltyDiscount: '"loyaltyDiscount"';
    allowLoyaltyEarn: '"allowLoyaltyEarn"';
    allowLoyaltyRedeem: '"allowLoyaltyRedeem"';
    deliveryProviderCode: '"deliveryProviderCode"';
    externalDeliveryId: '"externalDeliveryId"';
    providerPayloadSnapshot: '"providerPayloadSnapshot"';
    currencyCode: '"currencyCode"';
  },
  OrderRow,
  OrderInsert
> = {
  table: '"Order"',
  cols: {
    id: '"id"',
    customerId: '"customerId"',
    driverId: '"driverId"',
    orderSource: '"orderSource"',
    paymentMethod: '"paymentMethod"',
    subtotal: '"subtotal"',
    vatTotal: '"vatTotal"',
    deliveryFee: '"deliveryFee"',
    tipAmount: '"tipAmount"',
    totalAmount: '"totalAmount"',
    createdAt: '"createdAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    branchId: '"branchId"',
    status: '"status"',
    stateMachineCode: '"stateMachineCode"',
    idempotencyKey: '"idempotencyKey"',
    posTerminalId: '"posTerminalId"',
    posReceiptNumber: '"posReceiptNumber"',
    occurredAt: '"occurredAt"',
    syncedAt: '"syncedAt"',
    loyaltyPointsHeld: '"loyaltyPointsHeld"',
    loyaltyWalletScope: '"loyaltyWalletScope"',
    loyaltyDiscount: '"loyaltyDiscount"',
    allowLoyaltyEarn: '"allowLoyaltyEarn"',
    allowLoyaltyRedeem: '"allowLoyaltyRedeem"',
    deliveryProviderCode: '"deliveryProviderCode"',
    externalDeliveryId: '"externalDeliveryId"',
    providerPayloadSnapshot: '"providerPayloadSnapshot"',
    currencyCode: '"currencyCode"',
  },
} as const;

export interface OrderLineItemRow {
  id: string;
  orderId: string;
  itemName: string;
  frozenPrice: string;
  quantity: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  catalogItemId: string | null;
  vatRateSnapshot: string;
  vatAmountSnapshot: string;
  allergenFlagsSnapshot: string[];
  modifiersSnapshot: Record<string, unknown>;
}

export interface OrderLineItemInsert {
  id?: string;
  orderId: string;
  itemName: string;
  frozenPrice: string;
  quantity: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  catalogItemId?: string | null;
  vatRateSnapshot?: string;
  vatAmountSnapshot?: string;
  allergenFlagsSnapshot?: string[];
  modifiersSnapshot?: Record<string, unknown>;
}

export const OrderLineItemTable: TableMeta<
  {
    id: '"id"';
    orderId: '"orderId"';
    itemName: '"itemName"';
    frozenPrice: '"frozenPrice"';
    quantity: '"quantity"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    catalogItemId: '"catalogItemId"';
    vatRateSnapshot: '"vatRateSnapshot"';
    vatAmountSnapshot: '"vatAmountSnapshot"';
    allergenFlagsSnapshot: '"allergenFlagsSnapshot"';
    modifiersSnapshot: '"modifiersSnapshot"';
  },
  OrderLineItemRow,
  OrderLineItemInsert
> = {
  table: '"OrderLineItem"',
  cols: {
    id: '"id"',
    orderId: '"orderId"',
    itemName: '"itemName"',
    frozenPrice: '"frozenPrice"',
    quantity: '"quantity"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    catalogItemId: '"catalogItemId"',
    vatRateSnapshot: '"vatRateSnapshot"',
    vatAmountSnapshot: '"vatAmountSnapshot"',
    allergenFlagsSnapshot: '"allergenFlagsSnapshot"',
    modifiersSnapshot: '"modifiersSnapshot"',
  },
} as const;

export interface OrderLineModifierRow {
  id: string;
  orderLineItemId: string;
  modifierName: string;
  frozenPrice: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface OrderLineModifierInsert {
  id?: string;
  orderLineItemId: string;
  modifierName: string;
  frozenPrice: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const OrderLineModifierTable: TableMeta<
  {
    id: '"id"';
    orderLineItemId: '"orderLineItemId"';
    modifierName: '"modifierName"';
    frozenPrice: '"frozenPrice"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  OrderLineModifierRow,
  OrderLineModifierInsert
> = {
  table: '"OrderLineModifier"',
  cols: {
    id: '"id"',
    orderLineItemId: '"orderLineItemId"',
    modifierName: '"modifierName"',
    frozenPrice: '"frozenPrice"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface OrderMilestoneLogRow {
  id: string;
  orderId: string;
  milestone: string;
  createdAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface OrderMilestoneLogInsert {
  id?: string;
  orderId: string;
  milestone: string;
  createdAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const OrderMilestoneLogTable: TableMeta<
  {
    id: '"id"';
    orderId: '"orderId"';
    milestone: '"milestone"';
    createdAt: '"createdAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  OrderMilestoneLogRow,
  OrderMilestoneLogInsert
> = {
  table: '"OrderMilestoneLog"',
  cols: {
    id: '"id"',
    orderId: '"orderId"',
    milestone: '"milestone"',
    createdAt: '"createdAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface OrderOfferRow {
  id: string;
  orderId: string;
  driverId: string;
  status: string;
  createdAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface OrderOfferInsert {
  id?: string;
  orderId: string;
  driverId: string;
  status?: string;
  createdAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const OrderOfferTable: TableMeta<
  {
    id: '"id"';
    orderId: '"orderId"';
    driverId: '"driverId"';
    status: '"status"';
    createdAt: '"createdAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  OrderOfferRow,
  OrderOfferInsert
> = {
  table: '"OrderOffer"',
  cols: {
    id: '"id"',
    orderId: '"orderId"',
    driverId: '"driverId"',
    status: '"status"',
    createdAt: '"createdAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface PermissionRiskLevelRow {
  code: string;
  label: string;
  description: string;
  requiresConsent: boolean;
  requiresAuditReason: boolean;
  sortOrder: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string;
  updatedAt: Date;
  updatedBy: string;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface PermissionRiskLevelInsert {
  code: string;
  label: string;
  description: string;
  requiresConsent?: boolean;
  requiresAuditReason?: boolean;
  sortOrder?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy: string;
  updatedAt?: Date;
  updatedBy: string;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const PermissionRiskLevelTable: TableMeta<
  {
    code: '"code"';
    label: '"label"';
    description: '"description"';
    requiresConsent: '"requiresConsent"';
    requiresAuditReason: '"requiresAuditReason"';
    sortOrder: '"sortOrder"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  PermissionRiskLevelRow,
  PermissionRiskLevelInsert
> = {
  table: '"PermissionRiskLevel"',
  cols: {
    code: '"code"',
    label: '"label"',
    description: '"description"',
    requiresConsent: '"requiresConsent"',
    requiresAuditReason: '"requiresAuditReason"',
    sortOrder: '"sortOrder"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface PlatformStaffRoleRow {
  id: string;
  name: string;
  description: string | null;
  isSystemRole: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface PlatformStaffRoleInsert {
  id?: string;
  name: string;
  description?: string | null;
  isSystemRole?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const PlatformStaffRoleTable: TableMeta<
  {
    id: '"id"';
    name: '"name"';
    description: '"description"';
    isSystemRole: '"isSystemRole"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  PlatformStaffRoleRow,
  PlatformStaffRoleInsert
> = {
  table: '"PlatformStaffRole"',
  cols: {
    id: '"id"',
    name: '"name"',
    description: '"description"',
    isSystemRole: '"isSystemRole"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface PlatformStaffRolePermissionRow {
  id: string;
  platformStaffRoleId: string;
  permission: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface PlatformStaffRolePermissionInsert {
  id?: string;
  platformStaffRoleId: string;
  permission: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const PlatformStaffRolePermissionTable: TableMeta<
  {
    id: '"id"';
    platformStaffRoleId: '"platformStaffRoleId"';
    permission: '"permission"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  PlatformStaffRolePermissionRow,
  PlatformStaffRolePermissionInsert
> = {
  table: '"PlatformStaffRolePermission"',
  cols: {
    id: '"id"',
    platformStaffRoleId: '"platformStaffRoleId"',
    permission: '"permission"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface PosTerminalDeviceRow {
  id: string;
  brandId: string;
  branchId: string;
  deviceCode: string;
  label: string;
  terminalMode: string;
  tokenHash: string | null;
  status: string;
  pairedByStaffId: string | null;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
  revokedBy: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  stationNumber: string;
  hardwareId: string;
  hardwarePlatform: string;
  deviceModel: string | null;
  pairedIpAddress: string | null;
  assetTag: string | null;
}

export interface PosTerminalDeviceInsert {
  id?: string;
  brandId: string;
  branchId: string;
  deviceCode: string;
  label: string;
  terminalMode?: string;
  tokenHash?: string | null;
  status?: string;
  pairedByStaffId?: string | null;
  lastSeenAt?: Date | null;
  revokedAt?: Date | null;
  revokedBy?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  stationNumber: string;
  hardwareId: string;
  hardwarePlatform?: string;
  deviceModel?: string | null;
  pairedIpAddress?: string | null;
  assetTag?: string | null;
}

export const PosTerminalDeviceTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    branchId: '"branchId"';
    deviceCode: '"deviceCode"';
    label: '"label"';
    terminalMode: '"terminalMode"';
    tokenHash: '"tokenHash"';
    status: '"status"';
    pairedByStaffId: '"pairedByStaffId"';
    lastSeenAt: '"lastSeenAt"';
    revokedAt: '"revokedAt"';
    revokedBy: '"revokedBy"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    stationNumber: '"stationNumber"';
    hardwareId: '"hardwareId"';
    hardwarePlatform: '"hardwarePlatform"';
    deviceModel: '"deviceModel"';
    pairedIpAddress: '"pairedIpAddress"';
    assetTag: '"assetTag"';
  },
  PosTerminalDeviceRow,
  PosTerminalDeviceInsert
> = {
  table: '"PosTerminalDevice"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    branchId: '"branchId"',
    deviceCode: '"deviceCode"',
    label: '"label"',
    terminalMode: '"terminalMode"',
    tokenHash: '"tokenHash"',
    status: '"status"',
    pairedByStaffId: '"pairedByStaffId"',
    lastSeenAt: '"lastSeenAt"',
    revokedAt: '"revokedAt"',
    revokedBy: '"revokedBy"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    stationNumber: '"stationNumber"',
    hardwareId: '"hardwareId"',
    hardwarePlatform: '"hardwarePlatform"',
    deviceModel: '"deviceModel"',
    pairedIpAddress: '"pairedIpAddress"',
    assetTag: '"assetTag"',
  },
} as const;

export interface PricingPolicyRow {
  id: string;
  brandId: string;
  branchId: string | null;
  menuPricingMode: string;
  maxDirectPriceDeltaPercent: string;
  allowBranchLocalItems: boolean;
  maxDirectOrderDiscountPercent: string;
  allowFullCompWaiveOff: boolean;
  requireReasonForCompOrDiscount: boolean;
  maxDirectRefundAmount: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface PricingPolicyInsert {
  id?: string;
  brandId: string;
  branchId?: string | null;
  menuPricingMode?: string;
  maxDirectPriceDeltaPercent?: string;
  allowBranchLocalItems?: boolean;
  maxDirectOrderDiscountPercent?: string;
  allowFullCompWaiveOff?: boolean;
  requireReasonForCompOrDiscount?: boolean;
  maxDirectRefundAmount?: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const PricingPolicyTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    branchId: '"branchId"';
    menuPricingMode: '"menuPricingMode"';
    maxDirectPriceDeltaPercent: '"maxDirectPriceDeltaPercent"';
    allowBranchLocalItems: '"allowBranchLocalItems"';
    maxDirectOrderDiscountPercent: '"maxDirectOrderDiscountPercent"';
    allowFullCompWaiveOff: '"allowFullCompWaiveOff"';
    requireReasonForCompOrDiscount: '"requireReasonForCompOrDiscount"';
    maxDirectRefundAmount: '"maxDirectRefundAmount"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  PricingPolicyRow,
  PricingPolicyInsert
> = {
  table: '"PricingPolicy"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    branchId: '"branchId"',
    menuPricingMode: '"menuPricingMode"',
    maxDirectPriceDeltaPercent: '"maxDirectPriceDeltaPercent"',
    allowBranchLocalItems: '"allowBranchLocalItems"',
    maxDirectOrderDiscountPercent: '"maxDirectOrderDiscountPercent"',
    allowFullCompWaiveOff: '"allowFullCompWaiveOff"',
    requireReasonForCompOrDiscount: '"requireReasonForCompOrDiscount"',
    maxDirectRefundAmount: '"maxDirectRefundAmount"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface ProcessedEventRow {
  eventId: string;
  consumerName: string;
  processedAt: Date;
}

export interface ProcessedEventInsert {
  eventId: string;
  consumerName: string;
  processedAt?: Date;
}

export const ProcessedEventTable: TableMeta<
  {
    eventId: '"eventId"';
    consumerName: '"consumerName"';
    processedAt: '"processedAt"';
  },
  ProcessedEventRow,
  ProcessedEventInsert
> = {
  table: '"ProcessedEvent"',
  cols: {
    eventId: '"eventId"',
    consumerName: '"consumerName"',
    processedAt: '"processedAt"',
  },
} as const;

export interface PromotionRow {
  id: string;
  brandId: string | null;
  promoCode: string;
  discountType: string;
  discountValue: string;
  fundingSource: string;
  minSubtotal: string;
  maxDiscount: string | null;
  startDate: Date;
  endDate: Date;
  userUsageLimit: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  validDaysOfWeek: number[];
  validTimeStart: string | null;
  validTimeEnd: string | null;
  allowLoyaltyEarn: boolean;
  allowLoyaltyRedeem: boolean;
}

export interface PromotionInsert {
  id?: string;
  brandId?: string | null;
  promoCode: string;
  discountType: string;
  discountValue: string;
  fundingSource: string;
  minSubtotal?: string;
  maxDiscount?: string | null;
  startDate: Date;
  endDate: Date;
  userUsageLimit?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  validDaysOfWeek?: number[];
  validTimeStart?: string | null;
  validTimeEnd?: string | null;
  allowLoyaltyEarn?: boolean;
  allowLoyaltyRedeem?: boolean;
}

export const PromotionTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    promoCode: '"promoCode"';
    discountType: '"discountType"';
    discountValue: '"discountValue"';
    fundingSource: '"fundingSource"';
    minSubtotal: '"minSubtotal"';
    maxDiscount: '"maxDiscount"';
    startDate: '"startDate"';
    endDate: '"endDate"';
    userUsageLimit: '"userUsageLimit"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    validDaysOfWeek: '"validDaysOfWeek"';
    validTimeStart: '"validTimeStart"';
    validTimeEnd: '"validTimeEnd"';
    allowLoyaltyEarn: '"allowLoyaltyEarn"';
    allowLoyaltyRedeem: '"allowLoyaltyRedeem"';
  },
  PromotionRow,
  PromotionInsert
> = {
  table: '"Promotion"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    promoCode: '"promoCode"',
    discountType: '"discountType"',
    discountValue: '"discountValue"',
    fundingSource: '"fundingSource"',
    minSubtotal: '"minSubtotal"',
    maxDiscount: '"maxDiscount"',
    startDate: '"startDate"',
    endDate: '"endDate"',
    userUsageLimit: '"userUsageLimit"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    validDaysOfWeek: '"validDaysOfWeek"',
    validTimeStart: '"validTimeStart"',
    validTimeEnd: '"validTimeEnd"',
    allowLoyaltyEarn: '"allowLoyaltyEarn"',
    allowLoyaltyRedeem: '"allowLoyaltyRedeem"',
  },
} as const;

export interface PromotionApplicationRow {
  id: string;
  promotionId: string;
  orderId: string;
  userId: string;
  amountSaved: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface PromotionApplicationInsert {
  id?: string;
  promotionId: string;
  orderId: string;
  userId: string;
  amountSaved: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const PromotionApplicationTable: TableMeta<
  {
    id: '"id"';
    promotionId: '"promotionId"';
    orderId: '"orderId"';
    userId: '"userId"';
    amountSaved: '"amountSaved"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  PromotionApplicationRow,
  PromotionApplicationInsert
> = {
  table: '"PromotionApplication"',
  cols: {
    id: '"id"',
    promotionId: '"promotionId"',
    orderId: '"orderId"',
    userId: '"userId"',
    amountSaved: '"amountSaved"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface RegionalLegalAgreementRow {
  id: string;
  countryCode: string;
  agreementType: string;
  version: string;
  locale: string;
  title: string;
  summaryOfChanges: string | null;
  contentMarkdown: string;
  contentSha256: string;
  governingLawJurisdiction: string;
  disputeResolutionVenue: string;
  feeChangeNoticeDays: number;
  deactivationNoticeDays: number;
  payoutHoldMaxDays: number;
  requiresExplicitScrollToBottom: boolean;
  effectiveFrom: Date;
  supersededAt: Date | null;
  publishedByUserId: string;
  approvedByLegalUserId: string | null;
  isActive: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface RegionalLegalAgreementInsert {
  id?: string;
  countryCode: string;
  agreementType: string;
  version: string;
  locale: string;
  title: string;
  summaryOfChanges?: string | null;
  contentMarkdown: string;
  contentSha256: string;
  governingLawJurisdiction: string;
  disputeResolutionVenue: string;
  feeChangeNoticeDays: number;
  deactivationNoticeDays: number;
  payoutHoldMaxDays: number;
  requiresExplicitScrollToBottom?: boolean;
  effectiveFrom: Date;
  supersededAt?: Date | null;
  publishedByUserId: string;
  approvedByLegalUserId?: string | null;
  isActive?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const RegionalLegalAgreementTable: TableMeta<
  {
    id: '"id"';
    countryCode: '"countryCode"';
    agreementType: '"agreementType"';
    version: '"version"';
    locale: '"locale"';
    title: '"title"';
    summaryOfChanges: '"summaryOfChanges"';
    contentMarkdown: '"contentMarkdown"';
    contentSha256: '"contentSha256"';
    governingLawJurisdiction: '"governingLawJurisdiction"';
    disputeResolutionVenue: '"disputeResolutionVenue"';
    feeChangeNoticeDays: '"feeChangeNoticeDays"';
    deactivationNoticeDays: '"deactivationNoticeDays"';
    payoutHoldMaxDays: '"payoutHoldMaxDays"';
    requiresExplicitScrollToBottom: '"requiresExplicitScrollToBottom"';
    effectiveFrom: '"effectiveFrom"';
    supersededAt: '"supersededAt"';
    publishedByUserId: '"publishedByUserId"';
    approvedByLegalUserId: '"approvedByLegalUserId"';
    isActive: '"isActive"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  RegionalLegalAgreementRow,
  RegionalLegalAgreementInsert
> = {
  table: '"RegionalLegalAgreement"',
  cols: {
    id: '"id"',
    countryCode: '"countryCode"',
    agreementType: '"agreementType"',
    version: '"version"',
    locale: '"locale"',
    title: '"title"',
    summaryOfChanges: '"summaryOfChanges"',
    contentMarkdown: '"contentMarkdown"',
    contentSha256: '"contentSha256"',
    governingLawJurisdiction: '"governingLawJurisdiction"',
    disputeResolutionVenue: '"disputeResolutionVenue"',
    feeChangeNoticeDays: '"feeChangeNoticeDays"',
    deactivationNoticeDays: '"deactivationNoticeDays"',
    payoutHoldMaxDays: '"payoutHoldMaxDays"',
    requiresExplicitScrollToBottom: '"requiresExplicitScrollToBottom"',
    effectiveFrom: '"effectiveFrom"',
    supersededAt: '"supersededAt"',
    publishedByUserId: '"publishedByUserId"',
    approvedByLegalUserId: '"approvedByLegalUserId"',
    isActive: '"isActive"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface RegionalPaymentGatewayPolicyRow {
  id: string;
  countryCode: string;
  currencyCode: string;
  gatewayCode: string;
  displayName: string;
  supportedMethods: string;
  supportsAutoDebit: boolean;
  supportsPayouts: boolean;
  isDefaultForRegion: boolean;
  isActive: boolean;
  sortOrder: number;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface RegionalPaymentGatewayPolicyInsert {
  id?: string;
  countryCode: string;
  currencyCode: string;
  gatewayCode: string;
  displayName: string;
  supportedMethods: string;
  supportsAutoDebit?: boolean;
  supportsPayouts?: boolean;
  isDefaultForRegion?: boolean;
  isActive?: boolean;
  sortOrder?: number;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const RegionalPaymentGatewayPolicyTable: TableMeta<
  {
    id: '"id"';
    countryCode: '"countryCode"';
    currencyCode: '"currencyCode"';
    gatewayCode: '"gatewayCode"';
    displayName: '"displayName"';
    supportedMethods: '"supportedMethods"';
    supportsAutoDebit: '"supportsAutoDebit"';
    supportsPayouts: '"supportsPayouts"';
    isDefaultForRegion: '"isDefaultForRegion"';
    isActive: '"isActive"';
    sortOrder: '"sortOrder"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  RegionalPaymentGatewayPolicyRow,
  RegionalPaymentGatewayPolicyInsert
> = {
  table: '"RegionalPaymentGatewayPolicy"',
  cols: {
    id: '"id"',
    countryCode: '"countryCode"',
    currencyCode: '"currencyCode"',
    gatewayCode: '"gatewayCode"',
    displayName: '"displayName"',
    supportedMethods: '"supportedMethods"',
    supportsAutoDebit: '"supportsAutoDebit"',
    supportsPayouts: '"supportsPayouts"',
    isDefaultForRegion: '"isDefaultForRegion"',
    isActive: '"isActive"',
    sortOrder: '"sortOrder"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface SessionRow {
  id: string;
  userId: string;
  token: string;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  updatedAt: Date;
  impersonatedBy: string | null;
}

export interface SessionInsert {
  id?: string;
  userId: string;
  token: string;
  expiresAt: Date;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
  impersonatedBy?: string | null;
}

export const SessionTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    token: '"token"';
    expiresAt: '"expiresAt"';
    ipAddress: '"ipAddress"';
    userAgent: '"userAgent"';
    createdAt: '"createdAt"';
    updatedAt: '"updatedAt"';
    impersonatedBy: '"impersonatedBy"';
  },
  SessionRow,
  SessionInsert
> = {
  table: '"Session"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    token: '"token"',
    expiresAt: '"expiresAt"',
    ipAddress: '"ipAddress"',
    userAgent: '"userAgent"',
    createdAt: '"createdAt"',
    updatedAt: '"updatedAt"',
    impersonatedBy: '"impersonatedBy"',
  },
} as const;

export interface StaffBranchAssignmentRow {
  id: string;
  staffId: string;
  branchId: string;
  staffRoleId: string;
  isPrimary: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface StaffBranchAssignmentInsert {
  id?: string;
  staffId: string;
  branchId: string;
  staffRoleId: string;
  isPrimary?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const StaffBranchAssignmentTable: TableMeta<
  {
    id: '"id"';
    staffId: '"staffId"';
    branchId: '"branchId"';
    staffRoleId: '"staffRoleId"';
    isPrimary: '"isPrimary"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  StaffBranchAssignmentRow,
  StaffBranchAssignmentInsert
> = {
  table: '"StaffBranchAssignment"',
  cols: {
    id: '"id"',
    staffId: '"staffId"',
    branchId: '"branchId"',
    staffRoleId: '"staffRoleId"',
    isPrimary: '"isPrimary"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface StaffDirectPermissionRow {
  id: string;
  staffId: string;
  branchId: string;
  permission: string;
  effect: string;
  reason: string | null;
  validFrom: Date | null;
  expiresAt: Date | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface StaffDirectPermissionInsert {
  id?: string;
  staffId: string;
  branchId: string;
  permission: string;
  effect?: string;
  reason?: string | null;
  validFrom?: Date | null;
  expiresAt?: Date | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const StaffDirectPermissionTable: TableMeta<
  {
    id: '"id"';
    staffId: '"staffId"';
    branchId: '"branchId"';
    permission: '"permission"';
    effect: '"effect"';
    reason: '"reason"';
    validFrom: '"validFrom"';
    expiresAt: '"expiresAt"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  StaffDirectPermissionRow,
  StaffDirectPermissionInsert
> = {
  table: '"StaffDirectPermission"',
  cols: {
    id: '"id"',
    staffId: '"staffId"',
    branchId: '"branchId"',
    permission: '"permission"',
    effect: '"effect"',
    reason: '"reason"',
    validFrom: '"validFrom"',
    expiresAt: '"expiresAt"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface StaffRoleRow {
  id: string;
  brandId: string;
  name: string;
  description: string | null;
  isSystemRole: boolean;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface StaffRoleInsert {
  id?: string;
  brandId: string;
  name: string;
  description?: string | null;
  isSystemRole?: boolean;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const StaffRoleTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    name: '"name"';
    description: '"description"';
    isSystemRole: '"isSystemRole"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  StaffRoleRow,
  StaffRoleInsert
> = {
  table: '"StaffRole"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    name: '"name"',
    description: '"description"',
    isSystemRole: '"isSystemRole"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface StaffRolePermissionRow {
  id: string;
  staffRoleId: string;
  permission: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface StaffRolePermissionInsert {
  id?: string;
  staffRoleId: string;
  permission: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const StaffRolePermissionTable: TableMeta<
  {
    id: '"id"';
    staffRoleId: '"staffRoleId"';
    permission: '"permission"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  StaffRolePermissionRow,
  StaffRolePermissionInsert
> = {
  table: '"StaffRolePermission"',
  cols: {
    id: '"id"',
    staffRoleId: '"staffRoleId"',
    permission: '"permission"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface SupportTicketRow {
  id: string;
  brandId: string;
  branchId: string | null;
  requestedByStaffId: string;
  approvedByStaffId: string | null;
  approvedAt: Date | null;
  assignedPlatformUserId: string | null;
  scopePermission: string;
  reason: string;
  attachmentUrl: string | null;
  attachmentNote: string | null;
  status: string;
  expiresAt: Date;
  revokedByStaffId: string | null;
  revokedAt: Date | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface SupportTicketInsert {
  id?: string;
  brandId: string;
  branchId?: string | null;
  requestedByStaffId: string;
  approvedByStaffId?: string | null;
  approvedAt?: Date | null;
  assignedPlatformUserId?: string | null;
  scopePermission: string;
  reason: string;
  attachmentUrl?: string | null;
  attachmentNote?: string | null;
  status?: string;
  expiresAt: Date;
  revokedByStaffId?: string | null;
  revokedAt?: Date | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const SupportTicketTable: TableMeta<
  {
    id: '"id"';
    brandId: '"brandId"';
    branchId: '"branchId"';
    requestedByStaffId: '"requestedByStaffId"';
    approvedByStaffId: '"approvedByStaffId"';
    approvedAt: '"approvedAt"';
    assignedPlatformUserId: '"assignedPlatformUserId"';
    scopePermission: '"scopePermission"';
    reason: '"reason"';
    attachmentUrl: '"attachmentUrl"';
    attachmentNote: '"attachmentNote"';
    status: '"status"';
    expiresAt: '"expiresAt"';
    revokedByStaffId: '"revokedByStaffId"';
    revokedAt: '"revokedAt"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  SupportTicketRow,
  SupportTicketInsert
> = {
  table: '"SupportTicket"',
  cols: {
    id: '"id"',
    brandId: '"brandId"',
    branchId: '"branchId"',
    requestedByStaffId: '"requestedByStaffId"',
    approvedByStaffId: '"approvedByStaffId"',
    approvedAt: '"approvedAt"',
    assignedPlatformUserId: '"assignedPlatformUserId"',
    scopePermission: '"scopePermission"',
    reason: '"reason"',
    attachmentUrl: '"attachmentUrl"',
    attachmentNote: '"attachmentNote"',
    status: '"status"',
    expiresAt: '"expiresAt"',
    revokedByStaffId: '"revokedByStaffId"',
    revokedAt: '"revokedAt"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface SupportTicketAuditLogRow {
  id: string;
  ticketId: string;
  brandId: string;
  branchId: string | null;
  platformUserId: string;
  scopePermission: string;
  httpMethod: string;
  httpPath: string;
  targetResourceId: string | null;
  occurredAt: Date;
}

export interface SupportTicketAuditLogInsert {
  id?: string;
  ticketId: string;
  brandId: string;
  branchId?: string | null;
  platformUserId: string;
  scopePermission: string;
  httpMethod: string;
  httpPath: string;
  targetResourceId?: string | null;
  occurredAt?: Date;
}

export const SupportTicketAuditLogTable: TableMeta<
  {
    id: '"id"';
    ticketId: '"ticketId"';
    brandId: '"brandId"';
    branchId: '"branchId"';
    platformUserId: '"platformUserId"';
    scopePermission: '"scopePermission"';
    httpMethod: '"httpMethod"';
    httpPath: '"httpPath"';
    targetResourceId: '"targetResourceId"';
    occurredAt: '"occurredAt"';
  },
  SupportTicketAuditLogRow,
  SupportTicketAuditLogInsert
> = {
  table: '"SupportTicketAuditLog"',
  cols: {
    id: '"id"',
    ticketId: '"ticketId"',
    brandId: '"brandId"',
    branchId: '"branchId"',
    platformUserId: '"platformUserId"',
    scopePermission: '"scopePermission"',
    httpMethod: '"httpMethod"',
    httpPath: '"httpPath"',
    targetResourceId: '"targetResourceId"',
    occurredAt: '"occurredAt"',
  },
} as const;

export interface UserRow {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  image: string | null;
  role: string;
  createdAt: Date;
  updatedAt: Date;
  rowVersion: number;
  createdBy: string | null;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
  phoneNumber: string | null;
  phoneNumberVerified: boolean;
  banned: boolean | null;
  banReason: string | null;
  banExpires: Date | null;
  platformStaffRoleId: string | null;
}

export interface UserInsert {
  id?: string;
  email: string;
  name: string;
  emailVerified?: boolean;
  image?: string | null;
  role?: string;
  createdAt?: Date;
  updatedAt?: Date;
  rowVersion?: number;
  createdBy?: string | null;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
  phoneNumber?: string | null;
  phoneNumberVerified?: boolean;
  banned?: boolean | null;
  banReason?: string | null;
  banExpires?: Date | null;
  platformStaffRoleId?: string | null;
}

export const UserTable: TableMeta<
  {
    id: '"id"';
    email: '"email"';
    name: '"name"';
    emailVerified: '"emailVerified"';
    image: '"image"';
    role: '"role"';
    createdAt: '"createdAt"';
    updatedAt: '"updatedAt"';
    rowVersion: '"rowVersion"';
    createdBy: '"createdBy"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
    phoneNumber: '"phoneNumber"';
    phoneNumberVerified: '"phoneNumberVerified"';
    banned: '"banned"';
    banReason: '"banReason"';
    banExpires: '"banExpires"';
    platformStaffRoleId: '"platformStaffRoleId"';
  },
  UserRow,
  UserInsert
> = {
  table: '"User"',
  cols: {
    id: '"id"',
    email: '"email"',
    name: '"name"',
    emailVerified: '"emailVerified"',
    image: '"image"',
    role: '"role"',
    createdAt: '"createdAt"',
    updatedAt: '"updatedAt"',
    rowVersion: '"rowVersion"',
    createdBy: '"createdBy"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
    phoneNumber: '"phoneNumber"',
    phoneNumberVerified: '"phoneNumberVerified"',
    banned: '"banned"',
    banReason: '"banReason"',
    banExpires: '"banExpires"',
    platformStaffRoleId: '"platformStaffRoleId"',
  },
} as const;

export interface UserAddressRow {
  id: string;
  userId: string;
  label: string;
  address: string;
  postcodeSector: string;
  latitude: string;
  longitude: string;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
  deletedAt: Date | null;
  deletedBy: string | null;
}

export interface UserAddressInsert {
  id?: string;
  userId: string;
  label: string;
  address: string;
  postcodeSector?: string;
  latitude: string;
  longitude: string;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
  deletedAt?: Date | null;
  deletedBy?: string | null;
}

export const UserAddressTable: TableMeta<
  {
    id: '"id"';
    userId: '"userId"';
    label: '"label"';
    address: '"address"';
    postcodeSector: '"postcodeSector"';
    latitude: '"latitude"';
    longitude: '"longitude"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
    deletedAt: '"deletedAt"';
    deletedBy: '"deletedBy"';
  },
  UserAddressRow,
  UserAddressInsert
> = {
  table: '"UserAddress"',
  cols: {
    id: '"id"',
    userId: '"userId"',
    label: '"label"',
    address: '"address"',
    postcodeSector: '"postcodeSector"',
    latitude: '"latitude"',
    longitude: '"longitude"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
    deletedAt: '"deletedAt"',
    deletedBy: '"deletedBy"',
  },
} as const;

export interface VerificationRow {
  id: string;
  identifier: string;
  value: string;
  expiresAt: Date;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface VerificationInsert {
  id?: string;
  identifier: string;
  value: string;
  expiresAt: Date;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export const VerificationTable: TableMeta<
  {
    id: '"id"';
    identifier: '"identifier"';
    value: '"value"';
    expiresAt: '"expiresAt"';
    createdAt: '"createdAt"';
    updatedAt: '"updatedAt"';
  },
  VerificationRow,
  VerificationInsert
> = {
  table: '"Verification"',
  cols: {
    id: '"id"',
    identifier: '"identifier"',
    value: '"value"',
    expiresAt: '"expiresAt"',
    createdAt: '"createdAt"',
    updatedAt: '"updatedAt"',
  },
} as const;

export interface SagaStateRow {
  id: string;
  sagaType: string;
  correlationId: string;
  currentStep: string;
  status: string;
  statePayload: Record<string, unknown>;
  lastError: string | null;
  rowVersion: number;
  createdAt: Date;
  createdBy: string | null;
  updatedAt: Date;
  updatedBy: string | null;
}

export interface SagaStateInsert {
  id?: string;
  sagaType: string;
  correlationId: string;
  currentStep: string;
  status?: string;
  statePayload?: Record<string, unknown>;
  lastError?: string | null;
  rowVersion?: number;
  createdAt?: Date;
  createdBy?: string | null;
  updatedAt?: Date;
  updatedBy?: string | null;
}

export const SagaStateTable: TableMeta<
  {
    id: '"id"';
    sagaType: '"sagaType"';
    correlationId: '"correlationId"';
    currentStep: '"currentStep"';
    status: '"status"';
    statePayload: '"statePayload"';
    lastError: '"lastError"';
    rowVersion: '"rowVersion"';
    createdAt: '"createdAt"';
    createdBy: '"createdBy"';
    updatedAt: '"updatedAt"';
    updatedBy: '"updatedBy"';
  },
  SagaStateRow,
  SagaStateInsert
> = {
  table: '"_Saga_State"',
  cols: {
    id: '"id"',
    sagaType: '"sagaType"',
    correlationId: '"correlationId"',
    currentStep: '"currentStep"',
    status: '"status"',
    statePayload: '"statePayload"',
    lastError: '"lastError"',
    rowVersion: '"rowVersion"',
    createdAt: '"createdAt"',
    createdBy: '"createdBy"',
    updatedAt: '"updatedAt"',
    updatedBy: '"updatedBy"',
  },
} as const;
