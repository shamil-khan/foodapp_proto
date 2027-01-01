import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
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
import { StaffRoleCreatedEventHandler } from '@/iam/application/events/staff-role-created-event-handler';
import { StaffRoleDeletedEventHandler } from '@/iam/application/events/staff-role-deleted-event-handler';
import { StaffRoleUpdatedEventHandler } from '@/iam/application/events/staff-role-updated-event-handler';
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
  type UpdateStaffRoleCommand,
  UpdateStaffRoleCommandHandler,
} from '@/iam/application/staff-roles/update-staff-role-command-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type {
  StaffRoleCreatedPayload,
  StaffRoleDeletedPayload,
  StaffRoleUpdatedPayload,
} from '@/iam/domain/iam-events';
import { BillingBrandEntitlementAdapter } from '@/iam/infrastructure/billing-brand-entitlement-adapter';
import { BrandOnboardingAdapter } from '@/iam/infrastructure/brand-onboarding-adapter';

// Type-safe CQRS contract declarations for brand onboarding & custom brand role CRUD
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreateStaffRole: CommandSpec<CreateStaffRoleCommand, Result<CreateStaffRoleResult>>;
    UpdateStaffRole: CommandSpec<UpdateStaffRoleCommand, Result<void>>;
    DeleteStaffRole: CommandSpec<DeleteStaffRoleCommand, Result<void>>;
  }

  interface AppQueryMap {
    GetAssignablePermissions: QuerySpec<
      GetAssignablePermissionsQuery,
      AssignablePermissionsResponseDto
    >;
    GetBrandStaffRoles: QuerySpec<GetBrandStaffRolesQuery, StaffRoleWithRightsDto[]>;
  }
}

export const IAM_ROLES_TOKENS = {
  ONBOARDING_ADAPTER: 'iamBrandOnboardingAdapter',
  BRAND_ENTITLEMENT_PORT: 'iamBrandEntitlementPort',
  BRAND_ONBOARDING_EVENT_HANDLER: 'iamBrandOnboardingEventHandler',
  BRAND_COMPENSATION_EVENT_HANDLER: 'iamBrandCompensationEventHandler',
  STAFF_ROLE_CREATED_EVENT_HANDLER: 'staffRoleCreatedEventHandler',
  STAFF_ROLE_UPDATED_EVENT_HANDLER: 'staffRoleUpdatedEventHandler',
  STAFF_ROLE_DELETED_EVENT_HANDLER: 'staffRoleDeletedEventHandler',
  CREATE_STAFF_ROLE_HANDLER: 'createStaffRoleCommandHandler',
  UPDATE_STAFF_ROLE_HANDLER: 'updateStaffRoleCommandHandler',
  DELETE_STAFF_ROLE_HANDLER: 'deleteStaffRoleCommandHandler',
  GET_ASSIGNABLE_PERMISSIONS_HANDLER: 'getAssignablePermissionsQueryHandler',
  GET_BRAND_STAFF_ROLES_HANDLER: 'getBrandStaffRolesQueryHandler',
} as const;

export type IamRolesProvides = {
  iamBrandOnboardingAdapter: Spec<BrandOnboardingAdapter, 'singleton'>;
  iamBrandEntitlementPort: Spec<BrandEntitlements, 'singleton'>;
  iamBrandOnboardingEventHandler: Spec<BrandOnboardingEventHandler, 'singleton'>;
  iamBrandCompensationEventHandler: Spec<BrandCompensationEventHandler, 'singleton'>;
  staffRoleCreatedEventHandler: Spec<StaffRoleCreatedEventHandler, 'singleton'>;
  staffRoleUpdatedEventHandler: Spec<StaffRoleUpdatedEventHandler, 'singleton'>;
  staffRoleDeletedEventHandler: Spec<StaffRoleDeletedEventHandler, 'singleton'>;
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
  getAssignablePermissionsQueryHandler: Spec<GetAssignablePermissionsQueryHandler, 'singleton'>;
  getBrandStaffRolesQueryHandler: WithRequirements<
    Spec<GetBrandStaffRolesQueryHandler, 'scoped'>,
    'request'
  >;
};

// Registers brand onboarding handlers, subscription entitlement port, and custom brand RBAC role handlers
export function registerIamRolesBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamRolesProvides> {
  return container
    .registerClass(
      IAM_ROLES_TOKENS.ONBOARDING_ADAPTER,
      BrandOnboardingAdapter,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
      BillingBrandEntitlementAdapter,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER,
      BrandOnboardingEventHandler,
      [
        IAM_ROLES_TOKENS.ONBOARDING_ADAPTER,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER,
      BrandCompensationEventHandler,
      [
        IAM_ROLES_TOKENS.ONBOARDING_ADAPTER,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.STAFF_ROLE_CREATED_EVENT_HANDLER,
      StaffRoleCreatedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.STAFF_ROLE_UPDATED_EVENT_HANDLER,
      StaffRoleUpdatedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.STAFF_ROLE_DELETED_EVENT_HANDLER,
      StaffRoleDeletedEventHandler,
      [
        CORE_TOKENS.UOW,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.CREATE_STAFF_ROLE_HANDLER,
      CreateStaffRoleCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_ROLES_TOKENS.UPDATE_STAFF_ROLE_HANDLER,
      UpdateStaffRoleCommandHandler,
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
      IAM_ROLES_TOKENS.DELETE_STAFF_ROLE_HANDLER,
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
      IAM_ROLES_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER,
      GetAssignablePermissionsQueryHandler,
      [
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_ROLES_TOKENS.BRAND_ENTITLEMENT_PORT,
      ],
      'singleton',
    )
    .registerClass(
      IAM_ROLES_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER,
      GetBrandStaffRolesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    );
}

// Wires custom brand role commands onto CommandBus
export function registerIamRolesCommands(
  c: ContextResolver<InferContextResolved<IamRolesProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('CreateStaffRole', c.get(IAM_ROLES_TOKENS.CREATE_STAFF_ROLE_HANDLER), {
    requiredPermission: 'staff:role:create',
  });
  commandBus.register('UpdateStaffRole', c.get(IAM_ROLES_TOKENS.UPDATE_STAFF_ROLE_HANDLER), {
    requiredPermission: 'staff:role:update',
  });
  commandBus.register('DeleteStaffRole', c.get(IAM_ROLES_TOKENS.DELETE_STAFF_ROLE_HANDLER), {
    requiredPermission: 'staff:role:delete',
  });
}

// Wires brand role & assignable permission queries onto QueryBus
export function registerIamRolesQueries(
  c: ContextResolver<InferContextResolved<IamRolesProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'GetAssignablePermissions',
    c.get(IAM_ROLES_TOKENS.GET_ASSIGNABLE_PERMISSIONS_HANDLER),
  );
  queryBus.register('GetBrandStaffRoles', c.get(IAM_ROLES_TOKENS.GET_BRAND_STAFF_ROLES_HANDLER), {
    requiredPermission: 'staff:role:read',
  });
}

// Subscribes brand onboarding and custom brand role EventHandlers on EventBus
export function registerIamRolesSubscribers(
  scope: ContextResolver<InferContextResolved<IamRolesProvides>>,
  bus: InMemoryEventBus,
): void {
  bus.subscribe('BrandOnboarded', (event) =>
    scope
      .get(IAM_ROLES_TOKENS.BRAND_ONBOARDING_EVENT_HANDLER)
      .execute(event as DomainEvent<BrandOnboardingPayload>),
  );
  bus.subscribe('BrandOnboardingCompensationRequested', (event) =>
    scope
      .get(IAM_ROLES_TOKENS.BRAND_COMPENSATION_EVENT_HANDLER)
      .execute(event as DomainEvent<BrandCompensationPayload>),
  );
  bus.subscribe('StaffRoleCreated', (event) =>
    scope
      .get(IAM_ROLES_TOKENS.STAFF_ROLE_CREATED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffRoleCreatedPayload>),
  );
  bus.subscribe('StaffRoleUpdated', (event) =>
    scope
      .get(IAM_ROLES_TOKENS.STAFF_ROLE_UPDATED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffRoleUpdatedPayload>),
  );
  bus.subscribe('StaffRoleDeleted', (event) =>
    scope
      .get(IAM_ROLES_TOKENS.STAFF_ROLE_DELETED_EVENT_HANDLER)
      .execute(event as DomainEvent<StaffRoleDeletedPayload>),
  );
}
