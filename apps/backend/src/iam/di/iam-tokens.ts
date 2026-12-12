import type { Spec, WithRequirements } from '@inferdi/inferdi';
import type { SwitchPosBranchHandler } from '@/iam/application/branch-switch-command';
import type { BrandIamOnboardingHandler } from '@/iam/application/brand-onboarding-handlers';
import type {
  CreateCustomerAddressHandler,
  DeleteCustomerAddressHandler,
  GetCustomerPreferencesHandler,
  ResolveIpGeoLocationHandler,
  SaveCustomerSearchHandler,
  SyncGuestCustomerDataHandler,
  ToggleCustomerFavoriteHandler,
} from '@/iam/application/customer-preferences-handlers';
import type {
  CreateDeviceProvisioningRequestHandler,
  FulfillDeviceProvisioningRequestHandler,
  ListBranchDevicesHandler,
  ListDeviceProvisioningRequestsHandler,
  RequestDevicePairingHandler,
  ResolveDeviceContextHandler,
  RevokePosDeviceHandler,
  VerifyDevicePairingOtpHandler,
} from '@/iam/application/devices';
import type { LoginPosPinHandler } from '@/iam/application/pin-login-command';
import type { LoginPosStaffHandler } from '@/iam/application/pos-login-command';
import type {
  CreatePosStaffHandler,
  ListPosStaffHandler,
  LoginCustomerPhoneHandler,
  LoginPlatformAdminHandler,
} from '@/iam/application/prototype-auth-staff-handlers';
import type { GetCurrentActorHandler } from '@/iam/application/queries';
import type {
  AssignStaffBranchAccessHandler,
  CreateStaffRoleHandler,
  DeleteStaffRoleHandler,
  UpdateStaffRoleHandler,
} from '@/iam/application/role-commands';
import type {
  GetAssignablePermissionsHandler,
  GetBrandStaffRolesHandler,
} from '@/iam/application/role-queries';
import type { SetStaffPinHandler } from '@/iam/application/set-staff-pin-command';
import type { FakeDevDevicePairingOtpAdapter } from '@/iam/infrastructure/fake-otp-adapter';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';
import type { CustomerIamController } from '@/iam/services/customer-iam-controller';
import type { IamAuthController } from '@/iam/services/iam-auth-controller';
import type { IamStaffRoleController } from '@/iam/services/iam-staff-role-controller';
import type { PosDeviceController } from '@/iam/services/pos-device-controller';

export const IAM_TOKENS = {
  ROLE_PERMISSION_CACHE: 'rolePermissionCache',
  DEVICE_PAIRING_OTP_PORT: 'devicePairingOtpPort',
  BRAND_ONBOARDING_HANDLER: 'brandIamOnboardingHandler',
  LOGIN_CUSTOMER_PHONE_HANDLER: 'loginCustomerPhoneHandler',
  LOGIN_PLATFORM_ADMIN_HANDLER: 'loginPlatformAdminHandler',
  LOGIN_POS_STAFF_HANDLER: 'loginPosStaffHandler',
  LOGIN_POS_PIN_HANDLER: 'loginPosPinHandler',
  SET_STAFF_PIN_HANDLER: 'setStaffPinHandler',
  CREATE_POS_STAFF_HANDLER: 'createPosStaffHandler',
  LIST_POS_STAFF_HANDLER: 'listPosStaffHandler',
  SWITCH_POS_BRANCH_HANDLER: 'switchPosBranchHandler',
  GET_ASSIGNABLE_PERMISSIONS_HANDLER: 'getAssignablePermissionsHandler',
  GET_CURRENT_ACTOR_HANDLER: 'getCurrentActorHandler',
  GET_BRAND_STAFF_ROLES_HANDLER: 'getBrandStaffRolesHandler',
  CREATE_STAFF_ROLE_HANDLER: 'createStaffRoleHandler',
  UPDATE_STAFF_ROLE_HANDLER: 'updateStaffRoleHandler',
  DELETE_STAFF_ROLE_HANDLER: 'deleteStaffRoleHandler',
  ASSIGN_STAFF_BRANCH_ACCESS_HANDLER: 'assignStaffBranchAccessHandler',
  RESOLVE_IP_GEO_HANDLER: 'resolveIpGeoLocationHandler',
  GET_CUSTOMER_PREFERENCES_HANDLER: 'getCustomerPreferencesHandler',
  CREATE_CUSTOMER_ADDRESS_HANDLER: 'createCustomerAddressHandler',
  DELETE_CUSTOMER_ADDRESS_HANDLER: 'deleteCustomerAddressHandler',
  SAVE_CUSTOMER_SEARCH_HANDLER: 'saveCustomerSearchHandler',
  TOGGLE_CUSTOMER_FAVORITE_HANDLER: 'toggleCustomerFavoriteHandler',
  SYNC_GUEST_CUSTOMER_DATA_HANDLER: 'syncGuestCustomerDataHandler',
  RESOLVE_DEVICE_CONTEXT_HANDLER: 'resolveDeviceContextHandler',
  REQUEST_DEVICE_PAIRING_HANDLER: 'requestDevicePairingHandler',
  VERIFY_DEVICE_PAIRING_OTP_HANDLER: 'verifyDevicePairingOtpHandler',
  REVOKE_POS_DEVICE_HANDLER: 'revokePosDeviceHandler',
  LIST_BRANCH_DEVICES_HANDLER: 'listBranchDevicesHandler',
  CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER: 'createDeviceProvisioningRequestHandler',
  FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER: 'fulfillDeviceProvisioningRequestHandler',
  LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER: 'listDeviceProvisioningRequestsHandler',
  AUTH_CONTROLLER: 'iamAuthController',
  STAFF_ROLE_CONTROLLER: 'iamStaffRoleController',
  CUSTOMER_CONTROLLER: 'customerIamController',
  POS_DEVICE_CONTROLLER: 'posDeviceController',
} as const;

export type IamProvides = {
  rolePermissionCache: Spec<RolePermissionCache, 'singleton'>;
  devicePairingOtpPort: Spec<FakeDevDevicePairingOtpAdapter, 'singleton'>;
  loginCustomerPhoneHandler: Spec<LoginCustomerPhoneHandler, 'singleton'>;
  loginPlatformAdminHandler: Spec<LoginPlatformAdminHandler, 'singleton'>;
  loginPosStaffHandler: Spec<LoginPosStaffHandler, 'singleton'>;
  loginPosPinHandler: Spec<LoginPosPinHandler, 'singleton'>;
  setStaffPinHandler: WithRequirements<Spec<SetStaffPinHandler, 'scoped'>, 'request'>;
  createPosStaffHandler: WithRequirements<Spec<CreatePosStaffHandler, 'scoped'>, 'request'>;
  listPosStaffHandler: WithRequirements<Spec<ListPosStaffHandler, 'scoped'>, 'request'>;
  switchPosBranchHandler: WithRequirements<Spec<SwitchPosBranchHandler, 'scoped'>, 'request'>;
  getAssignablePermissionsHandler: Spec<GetAssignablePermissionsHandler, 'singleton'>;
  getCurrentActorHandler: WithRequirements<Spec<GetCurrentActorHandler, 'scoped'>, 'request'>;
  getBrandStaffRolesHandler: WithRequirements<Spec<GetBrandStaffRolesHandler, 'scoped'>, 'request'>;
  createStaffRoleHandler: WithRequirements<Spec<CreateStaffRoleHandler, 'scoped'>, 'request'>;
  updateStaffRoleHandler: WithRequirements<Spec<UpdateStaffRoleHandler, 'scoped'>, 'request'>;
  deleteStaffRoleHandler: WithRequirements<Spec<DeleteStaffRoleHandler, 'scoped'>, 'request'>;
  assignStaffBranchAccessHandler: WithRequirements<
    Spec<AssignStaffBranchAccessHandler, 'scoped'>,
    'request'
  >;
  resolveIpGeoLocationHandler: Spec<ResolveIpGeoLocationHandler, 'singleton'>;
  getCustomerPreferencesHandler: WithRequirements<
    Spec<GetCustomerPreferencesHandler, 'scoped'>,
    'request'
  >;
  createCustomerAddressHandler: WithRequirements<
    Spec<CreateCustomerAddressHandler, 'scoped'>,
    'request'
  >;
  deleteCustomerAddressHandler: WithRequirements<
    Spec<DeleteCustomerAddressHandler, 'scoped'>,
    'request'
  >;
  saveCustomerSearchHandler: WithRequirements<Spec<SaveCustomerSearchHandler, 'scoped'>, 'request'>;
  toggleCustomerFavoriteHandler: WithRequirements<
    Spec<ToggleCustomerFavoriteHandler, 'scoped'>,
    'request'
  >;
  syncGuestCustomerDataHandler: WithRequirements<
    Spec<SyncGuestCustomerDataHandler, 'scoped'>,
    'request'
  >;
  resolveDeviceContextHandler: Spec<ResolveDeviceContextHandler, 'singleton'>;
  requestDevicePairingHandler: Spec<RequestDevicePairingHandler, 'singleton'>;
  verifyDevicePairingOtpHandler: Spec<VerifyDevicePairingOtpHandler, 'singleton'>;
  revokePosDeviceHandler: WithRequirements<Spec<RevokePosDeviceHandler, 'scoped'>, 'request'>;
  listBranchDevicesHandler: WithRequirements<Spec<ListBranchDevicesHandler, 'scoped'>, 'request'>;
  createDeviceProvisioningRequestHandler: WithRequirements<
    Spec<CreateDeviceProvisioningRequestHandler, 'scoped'>,
    'request'
  >;
  fulfillDeviceProvisioningRequestHandler: WithRequirements<
    Spec<FulfillDeviceProvisioningRequestHandler, 'scoped'>,
    'request'
  >;
  listDeviceProvisioningRequestsHandler: WithRequirements<
    Spec<ListDeviceProvisioningRequestsHandler, 'scoped'>,
    'request'
  >;
  brandIamOnboardingHandler: Spec<BrandIamOnboardingHandler, 'singleton'>;
  iamAuthController: WithRequirements<Spec<IamAuthController, 'scoped'>, 'log' | 'request'>;
  iamStaffRoleController: WithRequirements<
    Spec<IamStaffRoleController, 'scoped'>,
    'log' | 'request'
  >;
  customerIamController: WithRequirements<Spec<CustomerIamController, 'scoped'>, 'log' | 'request'>;
  posDeviceController: WithRequirements<Spec<PosDeviceController, 'scoped'>, 'log' | 'request'>;
};

export type IamResolved = {
  loginCustomerPhoneHandler: LoginCustomerPhoneHandler;
  loginPlatformAdminHandler: LoginPlatformAdminHandler;
  loginPosStaffHandler: LoginPosStaffHandler;
  loginPosPinHandler: LoginPosPinHandler;
  setStaffPinHandler: SetStaffPinHandler;
  createPosStaffHandler: CreatePosStaffHandler;
  listPosStaffHandler: ListPosStaffHandler;
  switchPosBranchHandler: SwitchPosBranchHandler;
  getAssignablePermissionsHandler: GetAssignablePermissionsHandler;
  getCurrentActorHandler: GetCurrentActorHandler;
  getBrandStaffRolesHandler: GetBrandStaffRolesHandler;
  createStaffRoleHandler: CreateStaffRoleHandler;
  updateStaffRoleHandler: UpdateStaffRoleHandler;
  deleteStaffRoleHandler: DeleteStaffRoleHandler;
  assignStaffBranchAccessHandler: AssignStaffBranchAccessHandler;
  resolveIpGeoLocationHandler: ResolveIpGeoLocationHandler;
  getCustomerPreferencesHandler: GetCustomerPreferencesHandler;
  createCustomerAddressHandler: CreateCustomerAddressHandler;
  deleteCustomerAddressHandler: DeleteCustomerAddressHandler;
  saveCustomerSearchHandler: SaveCustomerSearchHandler;
  toggleCustomerFavoriteHandler: ToggleCustomerFavoriteHandler;
  syncGuestCustomerDataHandler: SyncGuestCustomerDataHandler;
  resolveDeviceContextHandler: ResolveDeviceContextHandler;
  requestDevicePairingHandler: RequestDevicePairingHandler;
  verifyDevicePairingOtpHandler: VerifyDevicePairingOtpHandler;
  revokePosDeviceHandler: RevokePosDeviceHandler;
  listBranchDevicesHandler: ListBranchDevicesHandler;
  createDeviceProvisioningRequestHandler: CreateDeviceProvisioningRequestHandler;
  fulfillDeviceProvisioningRequestHandler: FulfillDeviceProvisioningRequestHandler;
  listDeviceProvisioningRequestsHandler: ListDeviceProvisioningRequestsHandler;
  iamAuthController: IamAuthController;
  iamStaffRoleController: IamStaffRoleController;
  customerIamController: CustomerIamController;
  posDeviceController: PosDeviceController;
};
