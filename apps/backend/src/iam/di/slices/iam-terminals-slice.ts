import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import { PosTerminalPairedEventHandler } from '@/iam/application/events/pos-terminal-paired-event-handler';
import { PosTerminalRevokedEventHandler } from '@/iam/application/events/pos-terminal-revoked-event-handler';
import { PosTerminalUnpairedEventHandler } from '@/iam/application/events/pos-terminal-unpaired-event-handler';
import { TerminalRequestFulfilledEventHandler } from '@/iam/application/events/terminal-request-fulfilled-event-handler';
import { TerminalRequestSubmittedEventHandler } from '@/iam/application/events/terminal-request-submitted-event-handler';
import {
  type CheckStationAvailabilityQuery,
  CheckStationAvailabilityQueryHandler,
  type StationAvailabilityDto,
} from '@/iam/application/terminals/check-station-availability-query-handler';
import {
  type CreateTerminalRequestCommand,
  CreateTerminalRequestCommandHandler,
  type CreateTerminalRequestResult,
} from '@/iam/application/terminals/create-terminal-request-command-handler';
import {
  type ForceUnpairPosTerminalCommand,
  ForceUnpairPosTerminalCommandHandler,
} from '@/iam/application/terminals/force-unpair-pos-terminal-command-handler';
import {
  type FulfillTerminalRequestCommand,
  FulfillTerminalRequestCommandHandler,
  type FulfillTerminalRequestResult,
} from '@/iam/application/terminals/fulfill-terminal-request-command-handler';
import {
  type ListBranchTerminalsQuery,
  ListBranchTerminalsQueryHandler,
  type PosTerminalSummaryDto,
} from '@/iam/application/terminals/list-branch-terminals-query-handler';
import {
  type ListTerminalRequestsQuery,
  ListTerminalRequestsQueryHandler,
  type TerminalRequestDto,
} from '@/iam/application/terminals/list-terminal-requests-query-handler';
import {
  type RequestTerminalPairingCommand,
  RequestTerminalPairingCommandHandler,
  type RequestTerminalPairingResult,
} from '@/iam/application/terminals/request-terminal-pairing-command-handler';
import {
  type ResolvedTerminalGateStatus,
  type ResolveTerminalContextQuery,
  ResolveTerminalContextQueryHandler,
} from '@/iam/application/terminals/resolve-terminal-context-query-handler';
import {
  type RevokePosTerminalCommand,
  RevokePosTerminalCommandHandler,
} from '@/iam/application/terminals/revoke-pos-terminal-command-handler';
import {
  type UnpairPosTerminalCommand,
  UnpairPosTerminalCommandHandler,
} from '@/iam/application/terminals/unpair-pos-terminal-command-handler';
import {
  type VerifyTerminalPairingOtpCommand,
  VerifyTerminalPairingOtpCommandHandler,
  type VerifyTerminalPairingOtpResult,
} from '@/iam/application/terminals/verify-terminal-pairing-otp-command-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type {
  PosTerminalPairedPayload,
  PosTerminalRevokedPayload,
  PosTerminalUnpairedPayload,
  TerminalRequestFulfilledPayload,
  TerminalRequestSubmittedPayload,
} from '@/iam/domain/iam-events';
import { FakeDevDevicePairingOtpAdapter } from '@/iam/infrastructure/fake-otp-adapter';
import { PosTerminalController } from '@/iam/services/terminals/pos-terminal-controller';

// Type-safe CQRS contract declarations for POS terminal gate, OTP pairing & provisioning
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    RequestTerminalPairing: CommandSpec<
      RequestTerminalPairingCommand,
      Result<RequestTerminalPairingResult>
    >;
    VerifyTerminalPairingOtp: CommandSpec<
      VerifyTerminalPairingOtpCommand,
      Result<VerifyTerminalPairingOtpResult>
    >;
    RevokePosTerminal: CommandSpec<RevokePosTerminalCommand, Result<void>>;
    UnpairPosTerminal: CommandSpec<UnpairPosTerminalCommand, Result<void>>;
    ForceUnpairPosTerminal: CommandSpec<ForceUnpairPosTerminalCommand, Result<void>>;
    CreateTerminalRequest: CommandSpec<
      CreateTerminalRequestCommand,
      Result<CreateTerminalRequestResult>
    >;
    FulfillTerminalRequest: CommandSpec<
      FulfillTerminalRequestCommand,
      Result<FulfillTerminalRequestResult>
    >;
  }

  interface AppQueryMap {
    ResolveTerminalContext: QuerySpec<ResolveTerminalContextQuery, ResolvedTerminalGateStatus>;
    CheckStationAvailability: QuerySpec<CheckStationAvailabilityQuery, StationAvailabilityDto>;
    ListBranchTerminals: QuerySpec<ListBranchTerminalsQuery, PosTerminalSummaryDto[]>;
    ListTerminalRequests: QuerySpec<ListTerminalRequestsQuery, TerminalRequestDto[]>;
  }
}

const IAM_TERMINALS_TOKENS = {
  OTP_ADAPTER: 'devicePairingOtpAdapter',
  POS_DEVICE_PAIRED_EVENT_HANDLER: 'posDevicePairedEventHandler',
  POS_DEVICE_REVOKED_EVENT_HANDLER: 'posDeviceRevokedEventHandler',
  POS_DEVICE_UNPAIRED_EVENT_HANDLER: 'posDeviceUnpairedEventHandler',
  DEVICE_PROVISIONING_REQUESTED_EVENT_HANDLER: 'deviceProvisioningRequestedEventHandler',
  DEVICE_PROVISIONING_FULFILLED_EVENT_HANDLER: 'deviceProvisioningFulfilledEventHandler',
  RESOLVE_DEVICE_CONTEXT_HANDLER: 'resolveDeviceContextQueryHandler',
  CHECK_STATION_AVAILABILITY_HANDLER: 'checkStationAvailabilityQueryHandler',
  LIST_BRANCH_DEVICES_HANDLER: 'listBranchDevicesQueryHandler',
  REQUEST_DEVICE_PAIRING_HANDLER: 'requestDevicePairingCommandHandler',
  VERIFY_DEVICE_PAIRING_OTP_HANDLER: 'verifyDevicePairingOtpCommandHandler',
  REVOKE_POS_DEVICE_HANDLER: 'revokePosDeviceCommandHandler',
  UNPAIR_POS_DEVICE_HANDLER: 'unpairPosDeviceCommandHandler',
  FORCE_UNPAIR_POS_DEVICE_HANDLER: 'forceUnpairPosDeviceCommandHandler',
  LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER: 'listDeviceProvisioningRequestsQueryHandler',
  CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER: 'createDeviceProvisioningRequestCommandHandler',
  FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER: 'fulfillDeviceProvisioningRequestCommandHandler',
  DEVICE_CONTROLLER: 'posTerminalController',
} as const;

export type IamTerminalsProvides = {
  devicePairingOtpAdapter: Spec<FakeDevDevicePairingOtpAdapter, 'singleton'>;
  posDevicePairedEventHandler: Spec<PosTerminalPairedEventHandler, 'singleton'>;
  posDeviceRevokedEventHandler: Spec<PosTerminalRevokedEventHandler, 'singleton'>;
  posDeviceUnpairedEventHandler: Spec<PosTerminalUnpairedEventHandler, 'singleton'>;
  deviceProvisioningRequestedEventHandler: Spec<TerminalRequestSubmittedEventHandler, 'singleton'>;
  deviceProvisioningFulfilledEventHandler: Spec<TerminalRequestFulfilledEventHandler, 'singleton'>;
  resolveDeviceContextQueryHandler: Spec<ResolveTerminalContextQueryHandler, 'singleton'>;
  checkStationAvailabilityQueryHandler: Spec<CheckStationAvailabilityQueryHandler, 'singleton'>;
  listBranchDevicesQueryHandler: WithRequirements<
    Spec<ListBranchTerminalsQueryHandler, 'scoped'>,
    'request'
  >;
  requestDevicePairingCommandHandler: Spec<RequestTerminalPairingCommandHandler, 'singleton'>;
  verifyDevicePairingOtpCommandHandler: Spec<VerifyTerminalPairingOtpCommandHandler, 'singleton'>;
  revokePosDeviceCommandHandler: WithRequirements<
    Spec<RevokePosTerminalCommandHandler, 'scoped'>,
    'request'
  >;
  unpairPosDeviceCommandHandler: WithRequirements<
    Spec<UnpairPosTerminalCommandHandler, 'scoped'>,
    'request'
  >;
  forceUnpairPosDeviceCommandHandler: WithRequirements<
    Spec<ForceUnpairPosTerminalCommandHandler, 'scoped'>,
    'request'
  >;
  listDeviceProvisioningRequestsQueryHandler: WithRequirements<
    Spec<ListTerminalRequestsQueryHandler, 'scoped'>,
    'request'
  >;
  createDeviceProvisioningRequestCommandHandler: WithRequirements<
    Spec<CreateTerminalRequestCommandHandler, 'scoped'>,
    'request'
  >;
  fulfillDeviceProvisioningRequestCommandHandler: WithRequirements<
    Spec<FulfillTerminalRequestCommandHandler, 'scoped'>,
    'request'
  >;
  posTerminalController: Spec<PosTerminalController, 'singleton'>;
};

// Registers OTP adapter, device/provisioning EventHandlers, handlers, and PosTerminalController
export function registerIamTerminalsBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamTerminalsProvides> {
  return container
    .registerClass(
      IAM_TERMINALS_TOKENS.OTP_ADAPTER,
      FakeDevDevicePairingOtpAdapter,
      [
        CORE_TOKENS.ENV,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.POS_DEVICE_PAIRED_EVENT_HANDLER,
      PosTerminalPairedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.POS_DEVICE_REVOKED_EVENT_HANDLER,
      PosTerminalRevokedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.POS_DEVICE_UNPAIRED_EVENT_HANDLER,
      PosTerminalUnpairedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.DEVICE_PROVISIONING_REQUESTED_EVENT_HANDLER,
      TerminalRequestSubmittedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.DEVICE_PROVISIONING_FULFILLED_EVENT_HANDLER,
      TerminalRequestFulfilledEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.RESOLVE_DEVICE_CONTEXT_HANDLER,
      ResolveTerminalContextQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        IAM_AUTH_TOKENS.AUTH_REPO,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.CHECK_STATION_AVAILABILITY_HANDLER,
      CheckStationAvailabilityQueryHandler,
      [
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.LIST_BRANCH_DEVICES_HANDLER,
      ListBranchTerminalsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
        IAM_AUTH_TOKENS.ACTIVE_STAFF_TRACKER,
      ],
      'scoped',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.REQUEST_DEVICE_PAIRING_HANDLER,
      RequestTerminalPairingCommandHandler,
      [
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        IAM_TERMINALS_TOKENS.OTP_ADAPTER,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.VERIFY_DEVICE_PAIRING_OTP_HANDLER,
      VerifyTerminalPairingOtpCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.REVOKE_POS_DEVICE_HANDLER,
      RevokePosTerminalCommandHandler,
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
      IAM_TERMINALS_TOKENS.FORCE_UNPAIR_POS_DEVICE_HANDLER,
      ForceUnpairPosTerminalCommandHandler,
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
      IAM_TERMINALS_TOKENS.UNPAIR_POS_DEVICE_HANDLER,
      UnpairPosTerminalCommandHandler,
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
      IAM_TERMINALS_TOKENS.LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER,
      ListTerminalRequestsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER,
      CreateTerminalRequestCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_TERMINALS_TOKENS.FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER,
      FulfillTerminalRequestCommandHandler,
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
      IAM_TERMINALS_TOKENS.DEVICE_CONTROLLER,
      PosTerminalController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        IAM_AUTH_TOKENS.ACTIVE_STAFF_TRACKER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
      ],
      'singleton',
    );
}

// Wires terminal pairing, revocation & provisioning commands onto CommandBus
export function registerIamTerminalsCommands(
  c: ContextResolver<InferContextResolved<IamTerminalsProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'RequestTerminalPairing',
    c.get(IAM_TERMINALS_TOKENS.REQUEST_DEVICE_PAIRING_HANDLER),
  );
  commandBus.register(
    'VerifyTerminalPairingOtp',
    c.get(IAM_TERMINALS_TOKENS.VERIFY_DEVICE_PAIRING_OTP_HANDLER),
  );
  commandBus.register('RevokePosTerminal', c.get(IAM_TERMINALS_TOKENS.REVOKE_POS_DEVICE_HANDLER), {
    requiredPermission: 'pos:terminal:revoke',
  });
  commandBus.register('UnpairPosTerminal', c.get(IAM_TERMINALS_TOKENS.UNPAIR_POS_DEVICE_HANDLER), {
    requiredPermission: 'pos:terminal:unpair',
  });
  commandBus.register(
    'ForceUnpairPosTerminal',
    c.get(IAM_TERMINALS_TOKENS.FORCE_UNPAIR_POS_DEVICE_HANDLER),
    {
      requiredPermission: 'pos:terminal:force-unpair',
    },
  );
  commandBus.register(
    'CreateTerminalRequest',
    c.get(IAM_TERMINALS_TOKENS.CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER),
    {
      requiredPermission: 'pos:terminal:pair',
    },
  );
  commandBus.register(
    'FulfillTerminalRequest',
    c.get(IAM_TERMINALS_TOKENS.FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER),
    {
      requiredPermission: 'platform:terminal:create',
    },
  );
}

// Wires device gate & provisioning queries onto QueryBus
export function registerIamTerminalsQueries(
  c: ContextResolver<InferContextResolved<IamTerminalsProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'ResolveTerminalContext',
    c.get(IAM_TERMINALS_TOKENS.RESOLVE_DEVICE_CONTEXT_HANDLER),
  );
  queryBus.register(
    'CheckStationAvailability',
    c.get(IAM_TERMINALS_TOKENS.CHECK_STATION_AVAILABILITY_HANDLER),
  );
  queryBus.register(
    'ListBranchTerminals',
    c.get(IAM_TERMINALS_TOKENS.LIST_BRANCH_DEVICES_HANDLER),
    {
      requiredPermission: 'pos:terminal:read',
    },
  );
  queryBus.register(
    'ListTerminalRequests',
    c.get(IAM_TERMINALS_TOKENS.LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER),
  );
}

// Subscribes POS device & hardware provisioning read-model EventHandlers on EventBus
export function registerIamTerminalsSubscribers(
  scope: ContextResolver<InferContextResolved<IamTerminalsProvides>>,
  bus: InMemoryEventBus,
): void {
  bus.subscribe('PosTerminalPaired', (event) =>
    scope
      .get(IAM_TERMINALS_TOKENS.POS_DEVICE_PAIRED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosTerminalPairedPayload>),
  );
  bus.subscribe('PosTerminalRevoked', (event) =>
    scope
      .get(IAM_TERMINALS_TOKENS.POS_DEVICE_REVOKED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosTerminalRevokedPayload>),
  );
  bus.subscribe('PosTerminalUnpaired', (event) =>
    scope
      .get(IAM_TERMINALS_TOKENS.POS_DEVICE_UNPAIRED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosTerminalUnpairedPayload>),
  );
  bus.subscribe('TerminalRequestSubmitted', (event) =>
    scope
      .get(IAM_TERMINALS_TOKENS.DEVICE_PROVISIONING_REQUESTED_EVENT_HANDLER)
      .execute(event as DomainEvent<TerminalRequestSubmittedPayload>),
  );
  bus.subscribe('TerminalRequestFulfilled', (event) =>
    scope
      .get(IAM_TERMINALS_TOKENS.DEVICE_PROVISIONING_FULFILLED_EVENT_HANDLER)
      .execute(event as DomainEvent<TerminalRequestFulfilledPayload>),
  );
}
