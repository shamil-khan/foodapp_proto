import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import type { PlatformPermission } from '@/core/domain/shared-types';
import { PlatformRoleProjectedEventHandler } from '@/iam/application/events/platform-role-projected-event-handler';
import {
  type AssignPlatformStaffRoleCommand,
  AssignPlatformStaffRoleCommandHandler,
} from '@/iam/application/platform-roles/assign-platform-staff-role-command-handler';
import {
  type CreatePlatformRoleCommand,
  CreatePlatformRoleCommandHandler,
} from '@/iam/application/platform-roles/create-platform-role-command-handler';
import {
  type DeletePlatformRoleCommand,
  DeletePlatformRoleCommandHandler,
} from '@/iam/application/platform-roles/delete-platform-role-command-handler';
import {
  type ListPlatformRolesQuery,
  ListPlatformRolesQueryHandler,
  type PlatformRoleSummaryDto,
} from '@/iam/application/platform-roles/list-platform-roles-query-handler';
import {
  type ListPlatformStaffQuery,
  ListPlatformStaffQueryHandler,
  type PlatformStaffUserDto,
} from '@/iam/application/platform-roles/list-platform-staff-query-handler';
import {
  type UpdatePlatformRoleCommand,
  UpdatePlatformRoleCommandHandler,
} from '@/iam/application/platform-roles/update-platform-role-command-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type { PlatformStaffRoleAssignedPayload } from '@/iam/domain/iam-events';
import type {
  PlatformRoleCreatedPayload,
  PlatformRoleDeletedPayload,
  PlatformRoleUpdatedPayload,
} from '@/iam/domain/platform-role-aggregate';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreatePlatformRole: CommandSpec<
      CreatePlatformRoleCommand,
      Result<{
        readonly roleId: string;
        readonly name: string;
        readonly permissions: PlatformPermission[];
      }>
    >;
    UpdatePlatformRole: CommandSpec<UpdatePlatformRoleCommand, Result<void>>;
    DeletePlatformRole: CommandSpec<DeletePlatformRoleCommand, Result<void>>;
    AssignPlatformStaffRole: CommandSpec<
      AssignPlatformStaffRoleCommand,
      Result<{
        readonly userId: string;
        readonly platformStaffRoleId: string;
      }>
    >;
  }

  interface AppQueryMap {
    ListPlatformRoles: QuerySpec<ListPlatformRolesQuery, PlatformRoleSummaryDto[]>;
    ListPlatformStaff: QuerySpec<ListPlatformStaffQuery, readonly PlatformStaffUserDto[]>;
  }
}

export const IAM_PLATFORM_ROLES_TOKENS = {
  PLATFORM_ROLE_PROJECTED_EVENT_HANDLER: 'platformRoleProjectedEventHandler',
  CREATE_PLATFORM_ROLE_HANDLER: 'createPlatformRoleCommandHandler',
  UPDATE_PLATFORM_ROLE_HANDLER: 'updatePlatformRoleCommandHandler',
  DELETE_PLATFORM_ROLE_HANDLER: 'deletePlatformRoleCommandHandler',
  ASSIGN_PLATFORM_STAFF_ROLE_HANDLER: 'assignPlatformStaffRoleCommandHandler',
  LIST_PLATFORM_ROLES_HANDLER: 'listPlatformRolesQueryHandler',
  LIST_PLATFORM_STAFF_HANDLER: 'listPlatformStaffQueryHandler',
} as const;

export type IamPlatformRolesProvides = {
  platformRoleProjectedEventHandler: Spec<PlatformRoleProjectedEventHandler, 'singleton'>;
  createPlatformRoleCommandHandler: WithRequirements<
    Spec<CreatePlatformRoleCommandHandler, 'scoped'>,
    'request'
  >;
  updatePlatformRoleCommandHandler: WithRequirements<
    Spec<UpdatePlatformRoleCommandHandler, 'scoped'>,
    'request'
  >;
  deletePlatformRoleCommandHandler: WithRequirements<
    Spec<DeletePlatformRoleCommandHandler, 'scoped'>,
    'request'
  >;
  assignPlatformStaffRoleCommandHandler: WithRequirements<
    Spec<AssignPlatformStaffRoleCommandHandler, 'scoped'>,
    'request'
  >;
  listPlatformRolesQueryHandler: WithRequirements<
    Spec<ListPlatformRolesQueryHandler, 'scoped'>,
    'request'
  >;
  listPlatformStaffQueryHandler: WithRequirements<
    Spec<ListPlatformStaffQueryHandler, 'scoped'>,
    'request'
  >;
};

export function registerIamPlatformRolesBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamPlatformRolesProvides> {
  return container
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.PLATFORM_ROLE_PROJECTED_EVENT_HANDLER,
      PlatformRoleProjectedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.PLATFORM_ROLE_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.CREATE_PLATFORM_ROLE_HANDLER,
      CreatePlatformRoleCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.UPDATE_PLATFORM_ROLE_HANDLER,
      UpdatePlatformRoleCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.DELETE_PLATFORM_ROLE_HANDLER,
      DeletePlatformRoleCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.ASSIGN_PLATFORM_STAFF_ROLE_HANDLER,
      AssignPlatformStaffRoleCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.LIST_PLATFORM_ROLES_HANDLER,
      ListPlatformRolesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      IAM_PLATFORM_ROLES_TOKENS.LIST_PLATFORM_STAFF_HANDLER,
      ListPlatformStaffQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    );
}

export function registerIamPlatformRolesCommands(
  c: ContextResolver<InferContextResolved<IamPlatformRolesProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'CreatePlatformRole',
    c.get(IAM_PLATFORM_ROLES_TOKENS.CREATE_PLATFORM_ROLE_HANDLER),
    {
      requiredPermission: 'platform:role:create',
    },
  );
  commandBus.register(
    'UpdatePlatformRole',
    c.get(IAM_PLATFORM_ROLES_TOKENS.UPDATE_PLATFORM_ROLE_HANDLER),
    {
      requiredPermission: 'platform:role:update',
    },
  );
  commandBus.register(
    'DeletePlatformRole',
    c.get(IAM_PLATFORM_ROLES_TOKENS.DELETE_PLATFORM_ROLE_HANDLER),
    {
      requiredPermission: 'platform:role:delete',
    },
  );
  commandBus.register(
    'AssignPlatformStaffRole',
    c.get(IAM_PLATFORM_ROLES_TOKENS.ASSIGN_PLATFORM_STAFF_ROLE_HANDLER),
    {
      requiredPermission: 'platform:staff:assign-role',
    },
  );
}

export function registerIamPlatformRolesQueries(
  c: ContextResolver<InferContextResolved<IamPlatformRolesProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'ListPlatformRoles',
    c.get(IAM_PLATFORM_ROLES_TOKENS.LIST_PLATFORM_ROLES_HANDLER),
    {
      requiredPermission: 'platform:role:read',
    },
  );
  queryBus.register(
    'ListPlatformStaff',
    c.get(IAM_PLATFORM_ROLES_TOKENS.LIST_PLATFORM_STAFF_HANDLER),
    {
      requiredPermission: 'platform:role:read',
    },
  );
}

export function registerIamPlatformRolesSubscribers(
  scope: ContextResolver<InferContextResolved<IamPlatformRolesProvides>>,
  bus: InMemoryEventBus,
): void {
  const projector = scope.get(IAM_PLATFORM_ROLES_TOKENS.PLATFORM_ROLE_PROJECTED_EVENT_HANDLER);
  bus.subscribe('PlatformRoleCreated', (event) =>
    projector.execute(event as DomainEvent<PlatformRoleCreatedPayload>),
  );
  bus.subscribe('PlatformRoleUpdated', (event) =>
    projector.execute(event as DomainEvent<PlatformRoleUpdatedPayload>),
  );
  bus.subscribe('PlatformRoleDeleted', (event) =>
    projector.execute(event as DomainEvent<PlatformRoleDeletedPayload>),
  );
  bus.subscribe('PlatformStaffRoleAssigned', (event) =>
    projector.execute(event as DomainEvent<PlatformStaffRoleAssignedPayload>),
  );
}
