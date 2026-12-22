import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import {
  BrandCompensationEventHandler,
  type BrandCompensationPayload,
} from '@/iam/application/events/brand-compensation-event-handler';
import {
  BrandOnboardingEventHandler,
  type BrandOnboardingPayload,
} from '@/iam/application/events/brand-onboarding-event-handler';
import { PosStaffProvisionedEventHandler } from '@/iam/application/events/pos-staff-provisioned-event-handler';
import { StaffBranchAccessAssignedEventHandler } from '@/iam/application/events/staff-branch-access-assigned-event-handler';
import { StaffPinConfiguredEventHandler } from '@/iam/application/events/staff-pin-configured-event-handler';
import { StaffRoleCreatedEventHandler } from '@/iam/application/events/staff-role-created-event-handler';
import { StaffRoleDeletedEventHandler } from '@/iam/application/events/staff-role-deleted-event-handler';
import { StaffRoleUpdatedEventHandler } from '@/iam/application/events/staff-role-updated-event-handler';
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
  type AssignableRightsResponseDto,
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
  type SetStaffPinCommand,
  SetStaffPinCommandHandler,
  type SetStaffPinResult,
} from '@/iam/application/staff-roles/set-staff-pin-command-handler';
import {
  type UpdateStaffRoleCommand,
  UpdateStaffRoleCommandHandler,
} from '@/iam/application/staff-roles/update-staff-role-command-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type {
  PosStaffProvisionedPayload,
  StaffBranchAccessAssignedPayload,
  StaffPinConfiguredPayload,
  StaffRoleCreatedPayload,
  StaffRoleDeletedPayload,
  StaffRoleUpdatedPayload,
} from '@/iam/domain/iam-events';
import { BrandOnboardingAdapter } from '@/iam/infrastructure/brand-onboarding-adapter';
import { IamStaffRoleController } from '@/iam/services/staff-roles/iam-staff-role-controller';

// Type-safe CQRS contract declarations for brand RBAC roles & staff management
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    SetStaffPin: CommandSpec<SetStaffPinCommand, Result<SetStaffPinResult>>;
    CreatePosStaff: CommandSpec<CreatePosStaffCommand, Result<CreatePosStaffResult>>;
    CreateStaffRole: CommandSpec<CreateStaffRoleCommand, Result<CreateStaffRoleResult>>;
    UpdateStaffRole: CommandSpec<UpdateStaffRoleCommand, Result<void>>;
    DeleteStaffRole: CommandSpec<DeleteStaffRoleCommand, Result<void>>;
    AssignStaffBranchAccess: CommandSpec<AssignStaffBranchAccessCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListPosStaff: QuerySpec<ListPosStaffQuery, BrandStaffItemDto[]>;
    GetAssignablePermissions: QuerySpec<GetAssignablePermissionsQuery, AssignableRightsResponseDto>;
    GetBrandStaffRoles: QuerySpec<GetBrandStaffRolesQuery, StaffRoleWithRightsDto[]>;
  }
}

const IAM_STAFF_ROLES_TOKENS = {
  ONBOARDING_ADAPTER: 'iamBrandOnboardingAdapter',
  BRAND_ONBOARDING_EVENT_HANDLER: 'iamBrandOnboardingEventHandler',
  BRAND_COMPENSATION_EVENT_HANDLER: 'iamBrandCompensationEventHandler',
  STAFF_ROLE_CREATED_EVENT_HANDLER: 'staffRoleCreatedEventHandler',
  STAFF_ROLE_UPDATED_EVENT_HANDLER: 'staffRoleUpdatedEventHandler',
  STAFF_ROLE_DELETED_EVENT_HANDLER: 'staffRoleDeletedEventHandler',
  POS_STAFF_PROVISIONED_EVENT_HANDLER: 'posStaffProvisionedEventHandler',
  STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER: 'staffBranchAccessAssignedEventHandler',
  STAFF_PIN_CONFIGURED_EVENT_HANDLER: 'staffPinConfiguredEventHandler',
  SET_STAFF_PIN_HANDLER: 'setStaffPinCommandHandler',
  CREATE_POS_STAFF_HANDLER: 'createPosStaffCommandHandler',
  CREATE_STAFF_ROLE_HANDLER: 'createStaffRoleCommandHandler',
  UPDATE_STAFF_ROLE_HANDLER: 'updateStaffRoleCommandHandler',
  DELETE_STAFF_ROLE_HANDLER: 'deleteStaffRoleCommandHandler',
  ASSIGN_STAFF_BRANCH_ACCESS_HANDLER: 'assignStaffBranchAccessCommandHandler',
  LIST_POS_STAFF_HANDLER: 'listPosStaffQueryHandler',
  GET_ASSIGNABLE_PERMISSIONS_HANDLER: 'getAssignablePermissionsQueryHandler',
  GET_BRAND_STAFF_ROLES_HANDLER: 'getBrandStaffRolesQueryHandler',
  STAFF_ROLE_CONTROLLER: 'iamStaffRoleController',
} as const;

export type IamStaffRolesProvides = {
  iamBrandOnboardingAdapter: Spec<BrandOnboardingAdapter, 'singleton'>;
  iamBrandOnboardingEventHandler: Spec<BrandOnboardingEventHandler, 'singleton'>;
  iamBrandCompensationEventHandler: Spec<BrandCompensationEventHandler, 'singleton'>;
  staffRoleCreatedEventHandler: Spec<StaffRoleCreatedEventHandler, 'singleton'>;
  staffRoleUpdatedEventHandler: Spec<StaffRoleUpdatedEventHandler, 'singleton'>;
  staffRoleDeletedEventHandler: Spec<StaffRoleDeletedEventHandler, 'singleton'>;
  posStaffProvisionedEventHandler: Spec<PosStaffProvisionedEventHandler, 'singleton'>;
  staffBranchAccessAssignedEventHandler: Spec<StaffBranchAccessAssignedEventHandler, 'singleton'>;
  staffPinConfiguredEventHandler: Spec<StaffPinConfiguredEventHandler, 'singleton'>;
  setStaffPinCommandHandler: WithRequirements<Spec<SetStaffPinCommandHandler, 'scoped'>, 'request'>;
  createPosStaffCommandHandler: WithRequirements<
    Spec<CreatePosStaffCommandHandler, 'scoped'>,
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

// Registers onboarding adapter, read-model EventHandlers, RBAC/staff handlers, and IamStaffRoleController
export function registerIamStaffRolesBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamStaffRolesProvides> {
  return container
    .registerClass(
      IAM_STAFF_ROLES_TOKENS.ONBOARDING_ADAPTER,
      BrandOnboardingAdapter,
      [
        CORE_TOKENS.UOW,
      ],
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
      IAM_STAFF_ROLES_TOKENS.STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER,
      StaffBranchAccessAssignedEventHandler,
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
      [],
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
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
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
    {
      requiredPermission: 'staff:roles:manage',
    },
  );
  queryBus.register(
    'GetBrandStaffRoles',
    c.get(IAM_STAFF_ROLES_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER),
    {
      requiredPermission: 'staff:roles:manage',
    },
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
  bus.subscribe('StaffBranchAccessAssigned', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffBranchAccessAssignedPayload>),
  );
  bus.subscribe('StaffPinConfigured', (event) =>
    scope
      .get(IAM_STAFF_ROLES_TOKENS.STAFF_PIN_CONFIGURED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffPinConfiguredPayload>),
  );
}
