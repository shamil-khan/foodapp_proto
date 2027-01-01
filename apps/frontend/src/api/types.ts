import type { paths, Schemas } from '@/api/schema.generated';

// Re-exported OpenAPI domain & response models for zero inline DTO duplication in UI components
export type Permission = Schemas['Permission'];

export type BrandPermission = Schemas['BrandPermission'];

export type BrandOwnerPermission = Schemas['BrandOwnerPermission'];

export type TerminalMode = Schemas['TerminalMode'];

export type PosDeviceContextResponse = Schemas['PosDeviceContextResponse'];

export type RequestDevicePairingBody = Schemas['RequestDevicePairingBody'];

export type RequestDevicePairingResponse = Schemas['RequestDevicePairingResponse'];

export type VerifyDevicePairingOtpBody = Schemas['VerifyDevicePairingOtpBody'];

export type VerifyDevicePairingOtpResponse = Schemas['VerifyDevicePairingOtpResponse'];

export type DevPairDeviceBody = Schemas['DevPairDeviceBody'];

export type StationAvailabilityResponse = Schemas['StationAvailabilityResponse'];

export type PosDeviceSummary = Schemas['PosDeviceSummary'];

export type DeviceProvisioningRequest = Schemas['DeviceProvisioningRequest'];

export type CreateDeviceProvisioningRequestBody = Schemas['CreateDeviceProvisioningRequestBody'];

export type PermissionRiskPolicy = Schemas['PermissionRiskPolicy'];

export type BrandPermissionCatalogEntry = Schemas['BrandPermissionCatalogEntry'];

export type StaffRoleItem = Schemas['StaffRoleItem'];

export type CreateStaffRoleBody = Schemas['CreateStaffRoleBody'];

export type UpdateStaffRoleBody = Schemas['UpdateStaffRoleBody'];

export type BrandStaffItem = Schemas['BrandStaffItem'];

export type BrandStaffAssignment = BrandStaffItem['assignments'][number];

export type CreatePosStaffBody = Schemas['CreatePosStaffBody'];

export type UpdatePosStaffProfileBody = Schemas['UpdatePosStaffProfileBody'];

export type StaffProfileSummary = BrandStaffItem['profile'];

export type StaffIdProofItem = BrandStaffItem['idProofs'][number];

export type AssignStaffBranchAccessBody = Schemas['AssignStaffBranchAccessBody'];

export type DirectPermissionRule = Schemas['DirectPermissionRule'];

export type SuspendPosStaffBody = Schemas['SuspendPosStaffBody'];

export type ReinstatePosStaffBody = Schemas['ReinstatePosStaffBody'];

export type SetStaffPinBody = Schemas['SetStaffPinBody'];

export type PosLoginBody = Schemas['PosLoginBody'];

export type PosLoginResponse = Schemas['PosLoginResponse'];

export type PosStaffClaims = Schemas['PosStaffClaims'];

// ADR-026 Onboarding, Regional Billing, Legal Agreements, Risk Holds & Platform RBAC Types
export type RegisterBrandBody = Schemas['RegisterBrandBody'];

export type BrandType = RegisterBrandBody['brandType'];

export type BillingCycle = NonNullable<RegisterBrandBody['billingCycle']>;

export type RegionalOnboardingOptionsResponse =
  paths['/api/billing/onboarding-options']['get']['responses']['200']['content']['application/json'];

export type OnboardingPlanOption = RegionalOnboardingOptionsResponse['plans'][number];

export type OnboardingAddonOption = RegionalOnboardingOptionsResponse['addons'][number];

export type OnboardingGatewayOption = RegionalOnboardingOptionsResponse['gateways'][number];

export type OnboardingLegalAgreement = NonNullable<
  RegionalOnboardingOptionsResponse['legalAgreement']
>;

export type BrandSubscriptionResponse =
  paths['/api/billing/subscription']['get']['responses']['200']['content']['application/json'];

export type BrandPaymentCardListResponse =
  paths['/api/billing/cards']['get']['responses']['200']['content']['application/json'];

export type BrandPaymentCardSummary = BrandPaymentCardListResponse['cards'][number];

export type AddBrandCardBody = NonNullable<
  paths['/api/billing/cards']['post']['requestBody']
>['content']['application/json'];

export type BrandDiscountPresetsResponse =
  paths['/api/pos/catalog/discount-presets']['get']['responses']['200']['content']['application/json'];

export type BrandDiscountPresetItem = BrandDiscountPresetsResponse['presets'][number];

export type AdminBillingPoliciesResponse = Schemas['AdminBillingPoliciesResponse'];

export type AdminLegalAgreementsResponse = Schemas['AdminLegalAgreementsResponse'];

export type AdminBrandRiskHoldsResponse = Schemas['AdminBrandRiskHoldsResponse'];

export type AdminBillingComplianceLogsResponse = Schemas['AdminBillingComplianceLogsResponse'];

export type ListPlatformRolesResponse = Schemas['ListPlatformRolesResponse'];

export type ListPlatformStaffResponse = Schemas['ListPlatformStaffResponse'];
