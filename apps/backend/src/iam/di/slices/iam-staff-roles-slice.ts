import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import { createFileStoragePort, type FileStoragePort } from '@/config/storage';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import {
  BrandCompensationEventHandler,
  type BrandCompensationPayload,
} from '@/iam/application/events/brand-compensation-event-handler';
import {
  BrandOnboardingEventHandler,
  type BrandOnboardingPayload,
} from '@/iam/application/events/brand-onboarding-event-handler';
import { PosStaffProfileUpdatedEventHandler } from '@/iam/application/events/pos-staff-profile-updated-event-handler';
import { PosStaffProvisionedEventHandler } from '@/iam/application/events/pos-staff-provisioned-event-handler';
import { StaffBranchAccessAssignedEventHandler } from '@/iam/application/events/staff-branch-access-assigned-event-handler';
import { StaffOffboardedEventHandler } from '@/iam/application/events/staff-offboarded-event-handler';
import { StaffPinConfiguredEventHandler } from '@/iam/application/events/staff-pin-configured-event-handler';
import { StaffReinstatedEventHandler } from '@/iam/application/events/staff-reinstated-event-handler';
import { StaffRoleCreatedEventHandler } from '@/iam/application/events/staff-role-created-event-handler';
import { StaffRoleDeletedEventHandler } from '@/iam/application/events/staff-role-deleted-event-handler';
import { StaffRoleUpdatedEventHandler } from '@/iam/application/events/staff-role-updated-event-handler';
import { StaffSuspendedEventHandler } from '@/iam/application/events/staff-suspended-event-handler';
import {
  type AssignStaffBranchAccessCommand,
  AssignStaffBranchAccessCommandHandler,
} from '@/iam/application/staff-roles/assign-staff-branch-access-command-handler';
import {
  type CreatePosStaffCommand,
  CreatePosStaffCommandHandler,
  type CreatePosStaffResult,
} from '@/iam/application/staff-roles/create-pos-staff-command-handler';
import {
  type CreateStaffRoleCommand,
  CreateStaffRoleCommandHandler,
  type CreateStaffRoleResult,
} from '@/iam/application/staff-roles/create-staff-role-command-handler';
import {
  type DeleteStaffRoleCommand,
  DeleteStaffRoleCommandHandler,
} from '@/iam/application/staff-roles/delete-staff-role-command-handler';
import {
  type AssignablePermissionsResponseDto,
  type GetAssignablePermissionsQuery,
  GetAssignablePermissionsQueryHandler,
} from '@/iam/application/staff-roles/get-assignable-permissions-query-handler';
import {
  type GetBrandStaffRolesQuery,
  GetBrandStaffRolesQueryHandler,
  type StaffRoleWithRightsDto,
} from '@/iam/application/staff-roles/get-brand-staff-roles-query-handler';
import {
  type BrandStaffItemDto,
  type ListPosStaffQuery,
  ListPosStaffQueryHandler,
} from '@/iam/application/staff-roles/list-pos-staff-query-handler';
import {
  type OffboardPosStaffCommand,
  OffboardPosStaffCommandHandler,
} from '@/iam/application/staff-roles/offboard-pos-staff-command-handler';
import {
  type ReinstatePosStaffCommand,
  ReinstatePosStaffCommandHandler,
} from '@/iam/application/staff-roles/reinstate-pos-staff-command-handler';
import {
  type SetStaffPinCommand,
  SetStaffPinCommandHandler,
  type SetStaffPinResult,
} from '@/iam/application/staff-roles/set-staff-pin-command-handler';
import {
  type SuspendPosStaffCommand,
  SuspendPosStaffCommandHandler,
} from '@/iam/application/staff-roles/suspend-pos-staff-command-handler';
import {
  type UpdatePosStaffProfileCommand,
  UpdatePosStaffProfileCommandHandler,
} from '@/iam/application/staff-roles/update-pos-staff-profile-command-handler';
import {
  type UpdateStaffRoleCommand,
  UpdateStaffRoleCommandHandler,
} from '@/iam/application/staff-roles/update-staff-role-command-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type {
  PosStaffProfileUpdatedPayload,
  PosStaffProvisionedPayload,
  StaffBranchAccessAssignedPayload,
  StaffOffboardedPayload,
  StaffPinConfiguredPayload,
  StaffReinstatedPayload,
  StaffRoleCreatedPayload,
  StaffRoleDeletedPayload,
  StaffRoleUpdatedPayload,
  StaffSuspendedPayload,
} from '@/iam/domain/iam-events';
import { BrandOnboardingAdapter } from '@/iam/infrastructure/brand-onboarding-adapter';
import { DefaultAllowAllEntitlementAdapter } from '@/iam/infrastructure/default-allow-all-entitlement-adapter';
import { IamStaffRoleController } from '@/iam/services/staff-roles/iam-staff-role-controller';

// Type-safe CQRS contract declarations for brand RBAC roles & staff management
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    SetStaffPin: CommandSpec<SetStaffPinCommand, Result<SetStaffPinResult>>;
    CreatePosStaff: CommandSpec<CreatePosStaffCommand, Result<CreatePosStaffResult>>;
    UpdatePosStaffProfile: CommandSpec<UpdatePosStaffProfileCommand, Result<void>>;
    CreateStaffRole: CommandSpec<CreateStaffRoleCommand, Result<CreateStaffRoleResult>>;
    UpdateStaffRole: CommandSpec<UpdateStaffRoleCommand, Result<void>>;
    DeleteStaffRole: CommandSpec<DeleteStaffRoleCommand, Result<void>>;
    AssignStaffBranchAccess: CommandSpec<AssignStaffBranchAccessCommand, Result<void>>;
    SuspendPosStaff: CommandSpec<SuspendPosStaffCommand, Result<void>>;
    ReinstatePosStaff: CommandSpec<ReinstatePosStaffCommand, Result<void>>;
    OffboardPosStaff: CommandSpec<OffboardPosStaffCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListPosStaff: QuerySpec<ListPosStaffQuery, BrandStaffItemDto[]>;
    GetAssignablePermissions: QuerySpec<
      GetAssignablePermissionsQuery,
      AssignablePermissionsResponseDto
    >;
    GetBrandStaffRoles: QuerySpec<GetBrandStaffRolesQuery, StaffRoleWithRightsDto[]>;
  }
}

const IAM_STAFF_ROLES_TOKENS = {
  ONBOARDING_ADAPTER: 'iamBrandOnboardingAdapter',
  BRAND_ENTITLEMENT_PORT: 'iamBrandEntitlementPort',
  FILE_STORAGE_ADAPTER: 'iamFileStorageAdapter',
  BRAND_ONBOARDING_EVENT_HANDLER: 'iamBrandOnboardingEventHandler',
  BRAND_COMPENSATION_EVENT_HANDLER: 'iamBrandCompensationEventHandler',
  STAFF_ROLE_CREATED_EVENT_HANDLER: 'staffRoleCreatedEventHandler',
  STAFF_ROLE_UPDATED_EVENT_HANDLER: 'staffRoleUpdatedEventHandler',
  STAFF_ROLE_DELETED_EVENT_HANDLER: 'staffRoleDeletedEventHandler',
  POS_STAFF_PROVISIONED_EVENT_HANDLER: 'posStaffProvisionedEventHandler',
  POS_STAFF_PROFILE_UPDATED_EVENT_HANDLER: 'posStaffProfileUpdatedEventHandler',
  STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER: 'staffBranchAccessAssignedEventHandler',
  STAFF_SUSPENDED_EVENT_HANDLER: 'staffSuspendedEventHandler',
  STAFF_REINSTATED_EVENT_HANDLER: 'staffReinstatedEventHandler',
  STAFF_OFFBOARDED_EVENT_HANDLER: 'staffOffboardedEventHandler',
  STAFF_PIN_CONFIGURED_EVENT_HANDLER: 'staffPinConfiguredEventHandler',
  SET_STAFF_PIN_HANDLER: 'setStaffPinCommandHandler',
  CREATE_POS_STAFF_HANDLER: 'createPosStaffCommandHandler',
  UPDATE_POS_STAFF_PROFILE_HANDLER: 'updatePosStaffProfileCommandHandler',
  CREATE_STAFF_ROLE_HANDLER: 'createStaffRoleCommandHandler',
  UPDATE_STAFF_ROLE_HANDLER: 'updateStaffRoleCommandHandler',
  DELETE_STAFF_ROLE_HANDLER: 'deleteStaffRoleCommandHandler',
  ASSIGN_STAFF_BRANCH_ACCESS_HANDLER: 'assignStaffBranchAccessCommandHandler',
  SUSPEND_POS_STAFF_HANDLER: 'suspendPosStaffCommandHandler',
  REINSTATE_POS_STAFF_HANDLER: 'reinstatePosStaffCommandHandler',
  OFFBOARD_POS_STAFF_HANDLER: 'offboardPosStaffCommandHandler',
  LIST_POS_STAFF_HANDLER: 'listPosStaffQueryHandler',
  GET_ASSIGNABLE_PERMISSIONS_HANDLER: 'getAssignablePermissionsQueryHandler',
  GET_BRAND_STAFF_ROLES_HANDLER: 'getBrandStaffRolesQueryHandler',
  STAFF_ROLE_CONTROLLER: 'iamStaffRoleController',
} as const;

export type IamStaffRolesProvides = {
  iamBrandOnboardingAdapter: Spec<BrandOnboardingAdapter, 'singleton'>;
  iamBrandEntitlementPort: Spec<BrandEntitlements, 'singleton'>;
  iamFileStorageAdapter: Spec<FileStoragePort, 'singleton'>;
  iamBrandOnboardingEventHandler: Spec<BrandOnboardingEventHandler, 'singleton'>;
  iamBrandCompensationEventHandler: Spec<BrandCompensationEventHandler, 'singleton'>;
  staffRoleCreatedEventHandler: Spec<StaffRoleCreatedEventHandler, 'singleton'>;
  staffRoleUpdatedEventHandler: Spec<StaffRoleUpdatedEventHandler, 'singleton'>;
  staffRoleDeletedEventHandler: Spec<StaffRoleDeletedEventHandler, 'singleton'>;
  posStaffProvisionedEventHandler: Spec<PosStaffProvisionedEventHandler, 'singleton'>;
  posStaffProfileUpdatedEventHandler: Spec<PosStaffProfileUpdatedEventHandler, 'singleton'>;
  staffBranchAccessAssignedEventHandler: Spec<StaffBranchAccessAssignedEventHandler, 'singleton'>;
  staffSuspendedEventHandler: Spec<StaffSuspendedEventHandler, 'singleton'>;
  staffReinstatedEventHandler: Spec<StaffReinstatedEventHandler, 'singleton'>;
  staffOffboardedEventHandler: Spec<StaffOffboardedEventHandler, 'singleton'>;
  staffPinConfiguredEventHandler: Spec<StaffPinConfiguredEventHandler, 'singleton'>;
  setStaffPinCommandHandler: WithRequirements<Spec<SetStaffPinCommandHandler, 'scoped'>, 'request'>;
  createPosStaffCommandHandler: WithRequirements<
    Spec<CreatePosStaffCommandHandler, 'scoped'>,
    'request'
  >;
  updatePosStaffProfileCommandHandler: WithRequirements<
    Spec<UpdatePosStaffProfileCommandHandler, 'scoped'>,
    'request'
  >;
  createStaffRoleCommandHandler: WithRequirements<
    Spec<CreateStaffRoleCommandHandler, 'scoped'>,
    'request'
  >;
  updateStaffRoleCommandHandler: WithRequirements<
    Spec<UpdateStaffRoleCommandHandler, 'scoped'>,
    'request'
  >;
  deleteStaffRoleCommandHandler: WithRequirements<
    Spec<DeleteStaffRoleCommandHandler, 'scoped'>,
    'request'
  >;
  assignStaffBranchAccessCommandHandler: WithRequirements<
    Spec<AssignStaffBranchAccessCommandHandler, 'scoped'>,
    'request'
  >;
  suspendPosStaffCommandHandler: WithRequirements<
    Spec<SuspendPosStaffCommandHandler, 'scoped'>,
    'request'
  >;
  reinstatePosStaffCommandHandler: WithRequirements<
    Spec<ReinstatePosStaffCommandHandler, 'scoped'>,
    'request'
  >;
  offboardPosStaffCommandHandler: WithRequirements<
    Spec<OffboardPosStaffCommandHandler, 'scoped'>,
    'request'
  >;
  listPosStaffQueryHandler: WithRequirements<Spec<ListPosStaffQueryHandler, 'scoped'>, 'request'>;
  getAssignablePermissionsQueryHandler: Spec<GetAssignablePermissionsQueryHandler, 'singleton'>;
  getBrandStaffRolesQueryHandler: WithRequirements<
    Spec<GetBrandStaffRolesQueryHandler, 'scoped'>,
    'request'
  >;
  iamStaffRoleController: WithRequirements<
    Spec<IamStaffRoleController, 'scoped'>,
    'log' | 'request'
  >;
};

// Registers onboarding adapter, file storage, EventHandlers, RBAC/staff handlers, and IamStaffRoleController
export function registerIamStaffRolesBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamStaffRolesProvides> {
  return (
    container
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.ONBOARDING_ADAPTER,
        BrandOnboardingAdapter,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      // TODO(subscription-adr): Replace DefaultAllowAllEntitlementAdapter with subscription-backed adapter
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
        DefaultAllowAllEntitlementAdapter,
        [],
        'singleton',
      )
      .registerFactory(
        IAM_STAFF_ROLES_TOKENS.FILE_STORAGE_ADAPTER,
        () => createFileStoragePort(),
        [],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER,
        BrandOnboardingEventHandler,
        [
          IAM_STAFF_ROLES_TOKENS.ONBOARDING_ADAPTER,
          CORE_TOKENS.EVENT_BUS,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER,
        BrandCompensationEventHandler,
        [
          IAM_STAFF_ROLES_TOKENS.ONBOARDING_ADAPTER,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_CREATED_EVENT_HANDLER,
        StaffRoleCreatedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_UPDATED_EVENT_HANDLER,
        StaffRoleUpdatedEventHandler,
        [
          CORE_TOKENS.UOW,
          IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_DELETED_EVENT_HANDLER,
        StaffRoleDeletedEventHandler,
        [
          CORE_TOKENS.UOW,
          IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.POS_STAFF_PROVISIONED_EVENT_HANDLER,
        PosStaffProvisionedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.POS_STAFF_PROFILE_UPDATED_EVENT_HANDLER,
        PosStaffProfileUpdatedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER,
        StaffBranchAccessAssignedEventHandler,
        [
          CORE_TOKENS.UOW,
          IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_SUSPENDED_EVENT_HANDLER,
        StaffSuspendedEventHandler,
        [
          CORE_TOKENS.UOW,
          IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_REINSTATED_EVENT_HANDLER,
        StaffReinstatedEventHandler,
        [
          CORE_TOKENS.UOW,
          IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_OFFBOARDED_EVENT_HANDLER,
        StaffOffboardedEventHandler,
        [
          CORE_TOKENS.UOW,
          IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_PIN_CONFIGURED_EVENT_HANDLER,
        StaffPinConfiguredEventHandler,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REDIS,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.SET_STAFF_PIN_HANDLER,
        SetStaffPinCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.CREATE_POS_STAFF_HANDLER,
        CreatePosStaffCommandHandler,
        [
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_STAFF_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
          IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.UPDATE_POS_STAFF_PROFILE_HANDLER,
        UpdatePosStaffProfileCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_STAFF_ROLES_TOKENS.FILE_STORAGE_ADAPTER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.CREATE_STAFF_ROLE_HANDLER,
        CreateStaffRoleCommandHandler,
        [
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_STAFF_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.UPDATE_STAFF_ROLE_HANDLER,
        UpdateStaffRoleCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_STAFF_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.DELETE_STAFF_ROLE_HANDLER,
        DeleteStaffRoleCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER,
        AssignStaffBranchAccessCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_STAFF_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.SUSPEND_POS_STAFF_HANDLER,
        SuspendPosStaffCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.REINSTATE_POS_STAFF_HANDLER,
        ReinstatePosStaffCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.OFFBOARD_POS_STAFF_HANDLER,
        OffboardPosStaffCommandHandler,
        [
          CORE_TOKENS.REHYDRATOR,
          CORE_TOKENS.COMMITTER,
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.LIST_POS_STAFF_HANDLER,
        ListPosStaffQueryHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER,
        GetAssignablePermissionsQueryHandler,
        [
          IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
          IAM_STAFF_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
        ],
        'singleton',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER,
        GetBrandStaffRolesQueryHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_CONTROLLER,
        IamStaffRoleController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          IAM_STAFF_ROLES_TOKENS.FILE_STORAGE_ADAPTER,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
  );
}

// Wires staff & custom role commands onto CommandBus
export function registerIamStaffRolesCommands(
  c: ContextResolver<InferContextResolved<IamStaffRolesProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('SetStaffPin', c.get(IAM_STAFF_ROLES_TOKENS.SET_STAFF_PIN_HANDLER));
  commandBus.register('CreatePosStaff', c.get(IAM_STAFF_ROLES_TOKENS.CREATE_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:manage',
  });
  commandBus.register(
    'UpdatePosStaffProfile',
    c.get(IAM_STAFF_ROLES_TOKENS.UPDATE_POS_STAFF_PROFILE_HANDLER),
  );
  commandBus.register('CreateStaffRole', c.get(IAM_STAFF_ROLES_TOKENS.CREATE_STAFF_ROLE_HANDLER), {
    requiredPermission: 'staff:roles:manage',
  });
  commandBus.register('UpdateStaffRole', c.get(IAM_STAFF_ROLES_TOKENS.UPDATE_STAFF_ROLE_HANDLER), {
    requiredPermission: 'staff:roles:manage',
  });
  commandBus.register('DeleteStaffRole', c.get(IAM_STAFF_ROLES_TOKENS.DELETE_STAFF_ROLE_HANDLER), {
    requiredPermission: 'staff:roles:manage',
  });
  commandBus.register(
    'AssignStaffBranchAccess',
    c.get(IAM_STAFF_ROLES_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER),
    {
      requiredPermission: 'staff:manage',
    },
  );
  // Rank-based authorization (OWNER / BRAND_ADMIN / PLATFORM_STAFF) enforced inside handlers
  commandBus.register('SuspendPosStaff', c.get(IAM_STAFF_ROLES_TOKENS.SUSPEND_POS_STAFF_HANDLER));
  commandBus.register(
    'ReinstatePosStaff',
    c.get(IAM_STAFF_ROLES_TOKENS.REINSTATE_POS_STAFF_HANDLER),
  );
  commandBus.register('OffboardPosStaff', c.get(IAM_STAFF_ROLES_TOKENS.OFFBOARD_POS_STAFF_HANDLER));
}

// Wires staff & custom role queries onto QueryBus
export function registerIamStaffRolesQueries(
  c: ContextResolver<InferContextResolved<IamStaffRolesProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('ListPosStaff', c.get(IAM_STAFF_ROLES_TOKENS.LIST_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:manage',
  });
  queryBus.register(
    'GetAssignablePermissions',
    c.get(IAM_STAFF_ROLES_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER),
  );
  // Handler enforces brand scope + anyPermission('staff:roles:manage', 'staff:manage')
  queryBus.register(
    'GetBrandStaffRoles',
    c.get(IAM_STAFF_ROLES_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER),
  );
}

// Subscribes staff role, staff member, and brand onboarding EventHandlers on EventBus
export function registerIamStaffRolesSubscribers(
  scope: ContextResolver<InferContextResolved<IamStaffRolesProvides>>,
  bus: InMemoryEventBus,
): void {
  bus.subscribe('BrandProvisioned', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER)
      .execute(event as DomainEvent<BrandOnboardingPayload>),
  );
  bus.subscribe('BrandOnboardingCompensationRequested', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER)
      .execute(event as DomainEvent<BrandCompensationPayload>),
  );
  bus.subscribe('StaffRoleCreated', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_CREATED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffRoleCreatedPayload>),
  );
  bus.subscribe('StaffRoleUpdated', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_UPDATED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffRoleUpdatedPayload>),
  );
  bus.subscribe('StaffRoleDeleted', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_ROLE_DELETED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffRoleDeletedPayload>),
  );
  bus.subscribe('PosStaffProvisioned', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.POS_STAFF_PROVISIONED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosStaffProvisionedPayload>),
  );
  bus.subscribe('PosStaffProfileUpdated', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.POS_STAFF_PROFILE_UPDATED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosStaffProfileUpdatedPayload>),
  );
  bus.subscribe('StaffBranchAccessAssigned', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffBranchAccessAssignedPayload>),
  );
  bus.subscribe('StaffSuspended', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_SUSPENDED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffSuspendedPayload>),
  );
  bus.subscribe('StaffReinstated', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_REINSTATED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffReinstatedPayload>),
  );
  bus.subscribe('StaffOffboarded', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_OFFBOARDED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffOffboardedPayload>),
  );
  bus.subscribe('StaffPinConfigured', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_PIN_CONFIGURED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffPinConfiguredPayload>),
  );
}
