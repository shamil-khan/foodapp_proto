import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { Result } from '@/core/domain/result';
import {
  type ActiveActorProfileDto,
  type GetCurrentActorQuery,
  GetCurrentActorQueryHandler,
} from '@/iam/application/auth/get-current-actor-query-handler';
import {
  type LoginCustomerPhoneCommand,
  LoginCustomerPhoneCommandHandler,
} from '@/iam/application/auth/login-customer-phone-command-handler';
import {
  type LoginPlatformAdminCommand,
  LoginPlatformAdminCommandHandler,
} from '@/iam/application/auth/login-platform-admin-command-handler';
import {
  type LoginPosPinCommand,
  LoginPosPinCommandHandler,
} from '@/iam/application/auth/login-pos-pin-command-handler';
import {
  type LoginPosStaffCommand,
  LoginPosStaffCommandHandler,
} from '@/iam/application/auth/login-pos-staff-command-handler';
import {
  type SwitchPosBranchCommand,
  SwitchPosBranchCommandHandler,
} from '@/iam/application/auth/switch-pos-branch-command-handler';
import type {
  CustomerSessionClaims,
  PlatformStaffSessionClaims,
  PosStaffSessionClaims,
} from '@/iam/domain/auth-actor';
import { IamAuthRepository } from '@/iam/infrastructure/iam-auth-repository';
import { IamCryptoAdapter } from '@/iam/infrastructure/iam-crypto-adapter';
import { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';
import { PlatformRolePermissionCache } from '@/iam/infrastructure/platform-role-permission-cache';
import { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';
import { TerminalActiveStaffTracker } from '@/iam/infrastructure/terminal-active-staff-tracker';
import { IamAuthController } from '@/iam/services/auth/iam-auth-controller';

// Type-safe CQRS contract declarations for IAM authentication & shift sessions
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    LoginCustomerPhone: CommandSpec<LoginCustomerPhoneCommand, Result<CustomerSessionClaims>>;
    LoginPlatformAdmin: CommandSpec<LoginPlatformAdminCommand, Result<PlatformStaffSessionClaims>>;
    LoginPosStaff: CommandSpec<LoginPosStaffCommand, Result<PosStaffSessionClaims>>;
    LoginPosPin: CommandSpec<LoginPosPinCommand, Result<PosStaffSessionClaims>>;
    SwitchPosBranch: CommandSpec<SwitchPosBranchCommand, Result<PosStaffSessionClaims>>;
  }

  interface AppQueryMap {
    GetCurrentActor: QuerySpec<GetCurrentActorQuery, ActiveActorProfileDto | null>;
  }
}

export const IAM_AUTH_TOKENS = {
  CREDENTIAL_CRYPTO: 'iamCredentialCrypto',
  ROLE_PERMISSION_CACHE: 'rolePermissionCache',
  PLATFORM_ROLE_CACHE: 'platformRolePermissionCache',
  AUTH_REPO: 'iamAuthRepo',
  LOOKUP_ADAPTER: 'iamLookupAdapter',
  ACTIVE_STAFF_TRACKER: 'terminalActiveStaffTracker',
  LOGIN_CUSTOMER_PHONE_HANDLER: 'loginCustomerPhoneCommandHandler',
  LOGIN_PLATFORM_ADMIN_HANDLER: 'loginPlatformAdminCommandHandler',
  LOGIN_POS_STAFF_HANDLER: 'loginPosStaffCommandHandler',
  LOGIN_POS_PIN_HANDLER: 'loginPosPinCommandHandler',
  SWITCH_POS_BRANCH_HANDLER: 'switchPosBranchCommandHandler',
  GET_CURRENT_ACTOR_HANDLER: 'getCurrentActorQueryHandler',
  AUTH_CONTROLLER: 'iamAuthController',
} as const;

export type IamAuthProvides = {
  iamCredentialCrypto: Spec<IamCryptoAdapter, 'singleton'>;
  rolePermissionCache: Spec<RolePermissionCache, 'singleton'>;
  platformRolePermissionCache: Spec<PlatformRolePermissionCache, 'singleton'>;
  iamAuthRepo: Spec<IamAuthRepository, 'singleton'>;
  iamLookupAdapter: Spec<IamLookupAdapter, 'singleton'>;
  terminalActiveStaffTracker: Spec<TerminalActiveStaffTracker, 'singleton'>;
  loginCustomerPhoneCommandHandler: Spec<LoginCustomerPhoneCommandHandler, 'singleton'>;
  loginPlatformAdminCommandHandler: Spec<LoginPlatformAdminCommandHandler, 'singleton'>;
  loginPosStaffCommandHandler: Spec<LoginPosStaffCommandHandler, 'singleton'>;
  loginPosPinCommandHandler: Spec<LoginPosPinCommandHandler, 'singleton'>;
  switchPosBranchCommandHandler: WithRequirements<
    Spec<SwitchPosBranchCommandHandler, 'scoped'>,
    'request'
  >;
  getCurrentActorQueryHandler: WithRequirements<
    Spec<GetCurrentActorQueryHandler, 'scoped'>,
    'request'
  >;
  iamAuthController: Spec<IamAuthController, 'singleton'>;
};

// Registers shared IAM lookup/cache infrastructure, auth handlers, and IamAuthController
export function registerIamAuthBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & IamAuthProvides> {
  return container
    .registerClass(
      IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
      IamCryptoAdapter,
      [
        CORE_TOKENS.ENV,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      RolePermissionCache,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.PLATFORM_ROLE_CACHE,
      PlatformRolePermissionCache,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.AUTH_REPO,
      IamAuthRepository,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
      IamLookupAdapter,
      [
        CORE_TOKENS.READ_REPO,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.ACTIVE_STAFF_TRACKER,
      TerminalActiveStaffTracker,
      [
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER,
      LoginCustomerPhoneCommandHandler,
      [
        IAM_AUTH_TOKENS.AUTH_REPO,
        CORE_TOKENS.ENV,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER,
      LoginPlatformAdminCommandHandler,
      [
        IAM_AUTH_TOKENS.AUTH_REPO,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        IAM_AUTH_TOKENS.PLATFORM_ROLE_CACHE,
        CORE_TOKENS.ENV,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.LOGIN_POS_STAFF_HANDLER,
      LoginPosStaffCommandHandler,
      [
        IAM_AUTH_TOKENS.AUTH_REPO,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.LOGIN_POS_PIN_HANDLER,
      LoginPosPinCommandHandler,
      [
        IAM_AUTH_TOKENS.AUTH_REPO,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_AUTH_TOKENS.SWITCH_POS_BRANCH_HANDLER,
      SwitchPosBranchCommandHandler,
      [
        IAM_AUTH_TOKENS.AUTH_REPO,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_AUTH_TOKENS.GET_CURRENT_ACTOR_HANDLER,
      GetCurrentActorQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_AUTH_TOKENS.AUTH_CONTROLLER,
      IamAuthController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        IAM_AUTH_TOKENS.ACTIVE_STAFF_TRACKER,
      ],
      'singleton',
    );
}

// Wires authentication & shift commands onto CommandBus
export function registerIamAuthCommands(
  c: ContextResolver<InferContextResolved<IamAuthProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('LoginCustomerPhone', c.get(IAM_AUTH_TOKENS.LOGIN_CUSTOMER_PHONE_HANDLER));
  commandBus.register('LoginPlatformAdmin', c.get(IAM_AUTH_TOKENS.LOGIN_PLATFORM_ADMIN_HANDLER));
  commandBus.register('LoginPosStaff', c.get(IAM_AUTH_TOKENS.LOGIN_POS_STAFF_HANDLER));
  commandBus.register('LoginPosPin', c.get(IAM_AUTH_TOKENS.LOGIN_POS_PIN_HANDLER));
  commandBus.register('SwitchPosBranch', c.get(IAM_AUTH_TOKENS.SWITCH_POS_BRANCH_HANDLER));
}

// Wires actor profile query onto QueryBus
export function registerIamAuthQueries(
  c: ContextResolver<InferContextResolved<IamAuthProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('GetCurrentActor', c.get(IAM_AUTH_TOKENS.GET_CURRENT_ACTOR_HANDLER));
}
