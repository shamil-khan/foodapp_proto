import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import { createFileStoragePort, type FileStoragePort } from '@/config/storage';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import { PosStaffProfileUpdatedEventHandler } from '@/iam/application/events/pos-staff-profile-updated-event-handler';
import { PosStaffProvisionedEventHandler } from '@/iam/application/events/pos-staff-provisioned-event-handler';
import { StaffBranchAccessAssignedEventHandler } from '@/iam/application/events/staff-branch-access-assigned-event-handler';
import { StaffOffboardedEventHandler } from '@/iam/application/events/staff-offboarded-event-handler';
import { StaffPinConfiguredEventHandler } from '@/iam/application/events/staff-pin-configured-event-handler';
import { StaffReinstatedEventHandler } from '@/iam/application/events/staff-reinstated-event-handler';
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
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import { IAM_ROLES_TOKENS, type IamRolesProvides } from '@/iam/di/slices/iam-roles-slice';
import type {
  PosStaffProfileUpdatedPayload,
  PosStaffProvisionedPayload,
  StaffBranchAccessAssignedPayload,
  StaffOffboardedPayload,
  StaffPinConfiguredPayload,
  StaffReinstatedPayload,
  StaffSuspendedPayload,
} from '@/iam/domain/iam-events';
import { IamStaffRoleController } from '@/iam/services/staff-roles/iam-staff-role-controller';

// Type-safe CQRS contract declarations for brand staff member lifecycle
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    SetStaffPin: CommandSpec<SetStaffPinCommand, Result<SetStaffPinResult>>;
    CreatePosStaff: CommandSpec<CreatePosStaffCommand, Result<CreatePosStaffResult>>;
    UpdatePosStaffProfile: CommandSpec<UpdatePosStaffProfileCommand, Result<void>>;
    AssignStaffBranchAccess: CommandSpec<AssignStaffBranchAccessCommand, Result<void>>;
    SuspendPosStaff: CommandSpec<SuspendPosStaffCommand, Result<void>>;
    ReinstatePosStaff: CommandSpec<ReinstatePosStaffCommand, Result<void>>;
    OffboardPosStaff: CommandSpec<OffboardPosStaffCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListPosStaff: QuerySpec<ListPosStaffQuery, BrandStaffItemDto[]>;
  }
}

const IAM_STAFF_TOKENS = {
  FILE_STORAGE_ADAPTER: 'iamFileStorageAdapter',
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
  ASSIGN_STAFF_BRANCH_ACCESS_HANDLER: 'assignStaffBranchAccessCommandHandler',
  SUSPEND_POS_STAFF_HANDLER: 'suspendPosStaffCommandHandler',
  REINSTATE_POS_STAFF_HANDLER: 'reinstatePosStaffCommandHandler',
  OFFBOARD_POS_STAFF_HANDLER: 'offboardPosStaffCommandHandler',
  LIST_POS_STAFF_HANDLER: 'listPosStaffQueryHandler',
  STAFF_ROLE_CONTROLLER: 'iamStaffRoleController',
} as const;

export type IamStaffProvides = {
  iamFileStorageAdapter: Spec<FileStoragePort, 'singleton'>;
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
  iamStaffRoleController: Spec<IamStaffRoleController, 'singleton'>;
};

// Registers brand staff lifecycle handlers, ID proof storage port, and IamStaffRoleController
export function registerIamStaffBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides & IamRolesProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamRolesProvides & IamStaffProvides> {
  return container
    .registerFactory(
      IAM_STAFF_TOKENS.FILE_STORAGE_ADAPTER,
      () => createFileStoragePort(),
      [],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.POS_STAFF_PROVISIONED_EVENT_HANDLER,
      PosStaffProvisionedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.POS_STAFF_PROFILE_UPDATED_EVENT_HANDLER,
      PosStaffProfileUpdatedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER,
      StaffBranchAccessAssignedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.STAFF_SUSPENDED_EVENT_HANDLER,
      StaffSuspendedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.STAFF_REINSTATED_EVENT_HANDLER,
      StaffReinstatedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.STAFF_OFFBOARDED_EVENT_HANDLER,
      StaffOffboardedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.STAFF_PIN_CONFIGURED_EVENT_HANDLER,
      StaffPinConfiguredEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_STAFF_TOKENS.SET_STAFF_PIN_HANDLER,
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
      IAM_STAFF_TOKENS.CREATE_POS_STAFF_HANDLER,
      CreatePosStaffCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_STAFF_TOKENS.UPDATE_POS_STAFF_PROFILE_HANDLER,
      UpdatePosStaffProfileCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_STAFF_TOKENS.FILE_STORAGE_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_STAFF_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER,
      AssignStaffBranchAccessCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_STAFF_TOKENS.SUSPEND_POS_STAFF_HANDLER,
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
      IAM_STAFF_TOKENS.REINSTATE_POS_STAFF_HANDLER,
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
      IAM_STAFF_TOKENS.OFFBOARD_POS_STAFF_HANDLER,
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
      IAM_STAFF_TOKENS.LIST_POS_STAFF_HANDLER,
      ListPosStaffQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      IAM_STAFF_TOKENS.STAFF_ROLE_CONTROLLER,
      IamStaffRoleController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        IAM_STAFF_TOKENS.FILE_STORAGE_ADAPTER,
      ],
      'singleton',
    );
}

// Wires brand staff member commands onto CommandBus
export function registerIamStaffCommands(
  c: ContextResolver<InferContextResolved<IamStaffProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('SetStaffPin', c.get(IAM_STAFF_TOKENS.SET_STAFF_PIN_HANDLER));
  commandBus.register('CreatePosStaff', c.get(IAM_STAFF_TOKENS.CREATE_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:member:create',
  });
  commandBus.register(
    'UpdatePosStaffProfile',
    c.get(IAM_STAFF_TOKENS.UPDATE_POS_STAFF_PROFILE_HANDLER),
  );
  commandBus.register(
    'AssignStaffBranchAccess',
    c.get(IAM_STAFF_TOKENS.ASSIGN_STAFF_BRANCH_ACCESS_HANDLER),
    {
      requiredPermission: 'staff:member:update',
    },
  );
  commandBus.register('SuspendPosStaff', c.get(IAM_STAFF_TOKENS.SUSPEND_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:member:suspend',
    elevatedPermission: 'platform:brand:status-update',
  });
  commandBus.register('ReinstatePosStaff', c.get(IAM_STAFF_TOKENS.REINSTATE_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:member:reinstate',
    elevatedPermission: 'platform:brand:status-update',
  });
  commandBus.register('OffboardPosStaff', c.get(IAM_STAFF_TOKENS.OFFBOARD_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:member:offboard',
    elevatedPermission: 'platform:brand:status-update',
  });
}

// Wires brand staff listing query onto QueryBus
export function registerIamStaffQueries(
  c: ContextResolver<InferContextResolved<IamStaffProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('ListPosStaff', c.get(IAM_STAFF_TOKENS.LIST_POS_STAFF_HANDLER), {
    requiredPermission: 'staff:member:read',
  });
}

// Subscribes brand staff member lifecycle EventHandlers on EventBus
export function registerIamStaffSubscribers(
  scope: ContextResolver<InferContextResolved<IamStaffProvides>>,
  bus: InMemoryEventBus,
): void {
  bus.subscribe('PosStaffProvisioned', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.POS_STAFF_PROVISIONED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosStaffProvisionedPayload>),
  );
  bus.subscribe('PosStaffProfileUpdated', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.POS_STAFF_PROFILE_UPDATED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosStaffProfileUpdatedPayload>),
  );
  bus.subscribe('StaffBranchAccessAssigned', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.STAFF_BRANCH_ACCESS_ASSIGNED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffBranchAccessAssignedPayload>),
  );
  bus.subscribe('StaffSuspended', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.STAFF_SUSPENDED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffSuspendedPayload>),
  );
  bus.subscribe('StaffReinstated', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.STAFF_REINSTATED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffReinstatedPayload>),
  );
  bus.subscribe('StaffOffboarded', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.STAFF_OFFBOARDED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffOffboardedPayload>),
  );
  bus.subscribe('StaffPinConfigured', (event) =>
    scope
      .get(IAM_STAFF_TOKENS.STAFF_PIN_CONFIGURED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffPinConfiguredPayload>),
  );
}
