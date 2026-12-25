import type { Schemas } from '@/api/models.generated';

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
