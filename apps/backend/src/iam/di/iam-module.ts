import { defineBoundedContext } from '@/core/di/core-container';
import type { BrandIamOnboardingHandler } from '@/iam/application/brand-onboarding-handlers';
import { registerIamBindings } from '@/iam/di/iam-registrations';
import { IAM_TOKENS, type IamProvides, type IamResolved } from '@/iam/di/iam-tokens';
import { iamRoutes } from '@/iam/services/iam-routes';

export type { IamProvides, IamResolved };

export const iamModule = defineBoundedContext<IamProvides, IamResolved>({
  name: 'Iam',
  commandDeps: [
    IAM_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER,
    IAM_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER,
    IAM_TOKENS.LOGIN_POS_STAFF_HANDLER,
    IAM_TOKENS.LOGIN_POS_PIN_HANDLER,
    IAM_TOKENS.SET_STAFF_PIN_HANDLER,
    IAM_TOKENS.CREATE_POS_STAFF_HANDLER,
    IAM_TOKENS.SWITCH_POS_BRANCH_HANDLER,
    IAM_TOKENS.CREATE_STAFF_ROLE_HANDLER,
    IAM_TOKENS.UPDATE_STAFF_ROLE_HANDLER,
    IAM_TOKENS.DELETE_STAFF_ROLE_HANDLER,
    IAM_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER,
    IAM_TOKENS.CREATE_CUSTOMER_ADDRESS_HANDLER,
    IAM_TOKENS.DELETE_CUSTOMER_ADDRESS_HANDLER,
    IAM_TOKENS.SAVE_CUSTOMER_SEARCH_HANDLER,
    IAM_TOKENS.TOGGLE_CUSTOMER_FAVORITE_HANDLER,
    IAM_TOKENS.SYNC_GUEST_CUSTOMER_DATA_HANDLER,
    IAM_TOKENS.REQUEST_DEVICE_PAIRING_HANDLER,
    IAM_TOKENS.VERIFY_DEVICE_PAIRING_OTP_HANDLER,
    IAM_TOKENS.REVOKE_POS_DEVICE_HANDLER,
    IAM_TOKENS.CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER,
    IAM_TOKENS.FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER,
  ],
  queryDeps: [
    IAM_TOKENS.GET_CURRENT_ACTOR_HANDLER,
    IAM_TOKENS.LIST_POS_STAFF_HANDLER,
    IAM_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER,
    IAM_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER,
    IAM_TOKENS.RESOLVE_IP_GEO_HANDLER,
    IAM_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER,
    IAM_TOKENS.RESOLVE_DEVICE_CONTEXT_HANDLER,
    IAM_TOKENS.LIST_BRANCH_DEVICES_HANDLER,
    IAM_TOKENS.LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER,
  ],
  module: registerIamBindings,
  commands: (c, commandBus) => {
    commandBus.register('LoginCustomerPhone', c.get(IAM_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER));
    commandBus.register('LoginPlatformAdmin', c.get(IAM_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER));
    commandBus.register('LoginPosStaff', c.get(IAM_TOKENS.LOGIN_POS_STAFF_HANDLER));
    commandBus.register('LoginPosPin', c.get(IAM_TOKENS.LOGIN_POS_PIN_HANDLER));
    commandBus.register('SetStaffPin', c.get(IAM_TOKENS.SET_STAFF_PIN_HANDLER));
    commandBus.register('CreatePosStaff', c.get(IAM_TOKENS.CREATE_POS_STAFF_HANDLER), {
      requiredPermission: 'staff:manage',
    });
    commandBus.register('SwitchPosBranch', c.get(IAM_TOKENS.SWITCH_POS_BRANCH_HANDLER));
    commandBus.register('CreateStaffRole', c.get(IAM_TOKENS.CREATE_STAFF_ROLE_HANDLER), {
      requiredPermission: 'staff:roles:manage',
    });
    commandBus.register('UpdateStaffRole', c.get(IAM_TOKENS.UPDATE_STAFF_ROLE_HANDLER), {
      requiredPermission: 'staff:roles:manage',
    });
    commandBus.register('DeleteStaffRole', c.get(IAM_TOKENS.DELETE_STAFF_ROLE_HANDLER), {
      requiredPermission: 'staff:roles:manage',
    });
    commandBus.register(
      'AssignStaffBranchAccess',
      c.get(IAM_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER),
      {
        requiredPermission: 'staff:manage',
      },
    );
    commandBus.register('CreateCustomerAddress', c.get(IAM_TOKENS.CREATE_CUSTOMER_ADDRESS_HANDLER));
    commandBus.register('DeleteCustomerAddress', c.get(IAM_TOKENS.DELETE_CUSTOMER_ADDRESS_HANDLER));
    commandBus.register('SaveCustomerSearch', c.get(IAM_TOKENS.SAVE_CUSTOMER_SEARCH_HANDLER));
    commandBus.register(
      'ToggleCustomerFavorite',
      c.get(IAM_TOKENS.TOGGLE_CUSTOMER_FAVORITE_HANDLER),
    );
    commandBus.register(
      'SyncGuestCustomerData',
      c.get(IAM_TOKENS.SYNC_GUEST_CUSTOMER_DATA_HANDLER),
    );
    commandBus.register('RequestDevicePairing', c.get(IAM_TOKENS.REQUEST_DEVICE_PAIRING_HANDLER));
    commandBus.register(
      'VerifyDevicePairingOtp',
      c.get(IAM_TOKENS.VERIFY_DEVICE_PAIRING_OTP_HANDLER),
    );
    commandBus.register('RevokePosDevice', c.get(IAM_TOKENS.REVOKE_POS_DEVICE_HANDLER), {
      requiredPermission: 'pos:devices:pair',
    });
    commandBus.register(
      'CreateDeviceProvisioningRequest',
      c.get(IAM_TOKENS.CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER),
      {
        requiredPermission: 'pos:devices:pair',
      },
    );
    commandBus.register(
      'FulfillDeviceProvisioningRequest',
      c.get(IAM_TOKENS.FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER),
      {
        requiredPermission: 'platform:devices:provision',
      },
    );
  },
  queries: (c, queryBus) => {
    queryBus.register('GetCurrentActor', c.get(IAM_TOKENS.GET_CURRENT_ACTOR_HANDLER));
    queryBus.register('ListPosStaff', c.get(IAM_TOKENS.LIST_POS_STAFF_HANDLER), {
      requiredPermission: 'staff:manage',
    });
    queryBus.register(
      'GetAssignablePermissions',
      c.get(IAM_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER),
      {
        requiredPermission: 'staff:roles:manage',
      },
    );
    queryBus.register('GetBrandStaffRoles', c.get(IAM_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER), {
      requiredPermission: 'staff:roles:manage',
    });
    queryBus.register('ResolveIpGeoLocation', c.get(IAM_TOKENS.RESOLVE_IP_GEO_HANDLER));
    queryBus.register('GetCustomerPreferences', c.get(IAM_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER));
    queryBus.register('ResolveDeviceContext', c.get(IAM_TOKENS.RESOLVE_DEVICE_CONTEXT_HANDLER));
    queryBus.register('ListBranchDevices', c.get(IAM_TOKENS.LIST_BRANCH_DEVICES_HANDLER), {
      requiredPermission: 'pos:devices:pair',
    });
    queryBus.register(
      'ListDeviceProvisioningRequests',
      c.get(IAM_TOKENS.LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER),
    );
  },
  subscribers: (scope, bus) => {
    scope.get<BrandIamOnboardingHandler>(IAM_TOKENS.BRAND_ONBOARDING_HANDLER).register(bus);
  },
  routes: () => [
    {
      basePath: '/api',
      router: iamRoutes,
    },
  ],
});
