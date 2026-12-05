import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';
import { SwitchPosBranchHandler } from '@/iam/application/branch-switch-command';
import { BrandIamOnboardingHandler } from '@/iam/application/brand-onboarding-handlers';
import {
  CreateCustomerAddressHandler,
  DeleteCustomerAddressHandler,
  GetCustomerPreferencesHandler,
  ResolveIpGeoLocationHandler,
  SaveCustomerSearchHandler,
  SyncGuestCustomerDataHandler,
  ToggleCustomerFavoriteHandler,
} from '@/iam/application/customer-preferences-handlers';
import { LoginPosStaffHandler } from '@/iam/application/pos-login-command';
import {
  CreatePosStaffHandler,
  ListPosStaffHandler,
  LoginCustomerPhoneHandler,
  LoginPlatformAdminHandler,
} from '@/iam/application/prototype-auth-staff-handlers';
import { GetCurrentActorHandler } from '@/iam/application/queries';
import {
  AssignStaffBranchAccessHandler,
  CreateStaffRoleHandler,
  DeleteStaffRoleHandler,
  UpdateStaffRoleHandler,
} from '@/iam/application/role-commands';
import {
  GetAssignablePermissionsHandler,
  GetRestaurantStaffRolesHandler,
} from '@/iam/application/role-queries';
import { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';
import { IamController } from '@/iam/services/iam-controller';
import { iamRoutes } from '@/iam/services/iam-routes';

const IAM_TOKENS = {
  ROLE_PERMISSION_CACHE: 'rolePermissionCache',
  BRAND_ONBOARDING_HANDLER: 'brandIamOnboardingHandler',
  LOGIN_CUSTOMER_PHONE_HANDLER: 'loginCustomerPhoneHandler',
  LOGIN_PLATFORM_ADMIN_HANDLER: 'loginPlatformAdminHandler',
  LOGIN_POS_STAFF_HANDLER: 'loginPosStaffHandler',
  CREATE_POS_STAFF_HANDLER: 'createPosStaffHandler',
  LIST_POS_STAFF_HANDLER: 'listPosStaffHandler',
  SWITCH_POS_BRANCH_HANDLER: 'switchPosBranchHandler',
  GET_ASSIGNABLE_PERMISSIONS_HANDLER: 'getAssignablePermissionsHandler',
  GET_CURRENT_ACTOR_HANDLER: 'getCurrentActorHandler',
  GET_RESTAURANT_STAFF_ROLES_HANDLER: 'getRestaurantStaffRolesHandler',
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
  CONTROLLER: 'iamController',
} as const;

export type IamProvides = {
  rolePermissionCache: Spec<RolePermissionCache, 'singleton'>;
  loginCustomerPhoneHandler: Spec<LoginCustomerPhoneHandler, 'singleton'>;
  loginPlatformAdminHandler: Spec<LoginPlatformAdminHandler, 'singleton'>;
  loginPosStaffHandler: Spec<LoginPosStaffHandler, 'singleton'>;
  createPosStaffHandler: WithRequirements<Spec<CreatePosStaffHandler, 'scoped'>, 'request'>;
  listPosStaffHandler: WithRequirements<Spec<ListPosStaffHandler, 'scoped'>, 'request'>;
  switchPosBranchHandler: WithRequirements<Spec<SwitchPosBranchHandler, 'scoped'>, 'request'>;
  getAssignablePermissionsHandler: Spec<GetAssignablePermissionsHandler, 'singleton'>;
  getCurrentActorHandler: WithRequirements<Spec<GetCurrentActorHandler, 'scoped'>, 'request'>;
  getRestaurantStaffRolesHandler: WithRequirements<
    Spec<GetRestaurantStaffRolesHandler, 'scoped'>,
    'request'
  >;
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
  brandIamOnboardingHandler: Spec<BrandIamOnboardingHandler, 'singleton'>;
  iamController: WithRequirements<Spec<IamController, 'scoped'>, 'log' | 'request'>;
};

export type IamResolved = {
  loginCustomerPhoneHandler: LoginCustomerPhoneHandler;
  loginPlatformAdminHandler: LoginPlatformAdminHandler;
  loginPosStaffHandler: LoginPosStaffHandler;
  createPosStaffHandler: CreatePosStaffHandler;
  listPosStaffHandler: ListPosStaffHandler;
  switchPosBranchHandler: SwitchPosBranchHandler;
  getAssignablePermissionsHandler: GetAssignablePermissionsHandler;
  getCurrentActorHandler: GetCurrentActorHandler;
  getRestaurantStaffRolesHandler: GetRestaurantStaffRolesHandler;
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
};

export const iamModule = defineBoundedContext<IamProvides, IamResolved>({
  name: 'Iam',
  commandDeps: [
    IAM_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER,
    IAM_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER,
    IAM_TOKENS.LOGIN_POS_STAFF_HANDLER,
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
  ],
  queryDeps: [
    IAM_TOKENS.GET_CURRENT_ACTOR_HANDLER,
    IAM_TOKENS.LIST_POS_STAFF_HANDLER,
    IAM_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER,
    IAM_TOKENS.GET_RESTAURANT_STAFF_ROLES_HANDLER,
    IAM_TOKENS.RESOLVE_IP_GEO_HANDLER,
    IAM_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER,
  ],
  module: (container) =>
    container
      .registerClass(
        IAM_TOKENS.ROLE_PERMISSION_CACHE,
        RolePermissionCache,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.REDIS,
        ],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER,
        LoginCustomerPhoneHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER,
        LoginPlatformAdminHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.LOGIN_POS_STAFF_HANDLER,
        LoginPosStaffHandler,
        [
          CORE_TOKENS.UOW,
          IAM_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.CREATE_POS_STAFF_HANDLER,
        CreatePosStaffHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.AUTHZ,
          IAM_TOKENS.ROLE_PERMISSION_CACHE,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.LIST_POS_STAFF_HANDLER,
        ListPosStaffHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.SWITCH_POS_BRANCH_HANDLER,
        SwitchPosBranchHandler,
        [
          CORE_TOKENS.UOW,
          IAM_TOKENS.ROLE_PERMISSION_CACHE,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER,
        GetAssignablePermissionsHandler,
        [],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.GET_CURRENT_ACTOR_HANDLER,
        GetCurrentActorHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.GET_RESTAURANT_STAFF_ROLES_HANDLER,
        GetRestaurantStaffRolesHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.CREATE_STAFF_ROLE_HANDLER,
        CreateStaffRoleHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.UPDATE_STAFF_ROLE_HANDLER,
        UpdateStaffRoleHandler,
        [
          CORE_TOKENS.UOW,
          IAM_TOKENS.ROLE_PERMISSION_CACHE,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.DELETE_STAFF_ROLE_HANDLER,
        DeleteStaffRoleHandler,
        [
          CORE_TOKENS.UOW,
          IAM_TOKENS.ROLE_PERMISSION_CACHE,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER,
        AssignStaffBranchAccessHandler,
        [
          CORE_TOKENS.UOW,
          IAM_TOKENS.ROLE_PERMISSION_CACHE,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.RESOLVE_IP_GEO_HANDLER,
        ResolveIpGeoLocationHandler,
        [],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER,
        GetCustomerPreferencesHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.CREATE_CUSTOMER_ADDRESS_HANDLER,
        CreateCustomerAddressHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.DELETE_CUSTOMER_ADDRESS_HANDLER,
        DeleteCustomerAddressHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.SAVE_CUSTOMER_SEARCH_HANDLER,
        SaveCustomerSearchHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.TOGGLE_CUSTOMER_FAVORITE_HANDLER,
        ToggleCustomerFavoriteHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.SYNC_GUEST_CUSTOMER_DATA_HANDLER,
        SyncGuestCustomerDataHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_TOKENS.BRAND_ONBOARDING_HANDLER,
        BrandIamOnboardingHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.EVENT_BUS,
        ],
        'singleton',
      )
      .registerClass(
        IAM_TOKENS.CONTROLLER,
        IamController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    commandBus.register('LoginCustomerPhone', c.get(IAM_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER));
    commandBus.register('LoginPlatformAdmin', c.get(IAM_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER));
    commandBus.register('LoginPosStaff', c.get(IAM_TOKENS.LOGIN_POS_STAFF_HANDLER));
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
    queryBus.register(
      'GetRestaurantStaffRoles',
      c.get(IAM_TOKENS.GET_RESTAURANT_STAFF_ROLES_HANDLER),
      {
        requiredPermission: 'staff:roles:manage',
      },
    );
    queryBus.register('ResolveIpGeoLocation', c.get(IAM_TOKENS.RESOLVE_IP_GEO_HANDLER));
    queryBus.register('GetCustomerPreferences', c.get(IAM_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER));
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
