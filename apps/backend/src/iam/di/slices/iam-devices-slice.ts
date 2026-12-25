import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import {
  type CheckStationAvailabilityQuery,
  CheckStationAvailabilityQueryHandler,
  type StationAvailabilityDto,
} from '@/iam/application/devices/check-station-availability-query-handler';
import {
  type CreateDeviceProvisioningRequestCommand,
  CreateDeviceProvisioningRequestCommandHandler,
  type CreateDeviceProvisioningRequestResult,
} from '@/iam/application/devices/create-device-provisioning-request-command-handler';
import {
  type FulfillDeviceProvisioningRequestCommand,
  FulfillDeviceProvisioningRequestCommandHandler,
  type FulfillDeviceProvisioningResult,
} from '@/iam/application/devices/fulfill-device-provisioning-command-handler';
import {
  type ListBranchDevicesQuery,
  ListBranchDevicesQueryHandler,
  type PosDeviceSummaryDto,
} from '@/iam/application/devices/list-branch-devices-query-handler';
import {
  type DeviceProvisioningRequestDto,
  type ListDeviceProvisioningRequestsQuery,
  ListDeviceProvisioningRequestsQueryHandler,
} from '@/iam/application/devices/list-device-provisioning-requests-query-handler';
import {
  type RequestDevicePairingCommand,
  RequestDevicePairingCommandHandler,
  type RequestDevicePairingResult,
} from '@/iam/application/devices/request-device-pairing-command-handler';
import {
  type ResolveDeviceContextQuery,
  ResolveDeviceContextQueryHandler,
  type ResolvedDeviceGateStatus,
} from '@/iam/application/devices/resolve-device-context-query-handler';
import {
  type RevokePosDeviceCommand,
  RevokePosDeviceCommandHandler,
} from '@/iam/application/devices/revoke-pos-device-command-handler';
import {
  type UnpairPosDeviceCommand,
  UnpairPosDeviceCommandHandler,
} from '@/iam/application/devices/unpair-pos-device-command-handler';
import {
  type VerifyDevicePairingOtpCommand,
  VerifyDevicePairingOtpCommandHandler,
  type VerifyDevicePairingOtpResult,
} from '@/iam/application/devices/verify-device-pairing-otp-command-handler';
import { DeviceProvisioningFulfilledEventHandler } from '@/iam/application/events/device-provisioning-fulfilled-event-handler';
import { DeviceProvisioningRequestedEventHandler } from '@/iam/application/events/device-provisioning-requested-event-handler';
import { PosDevicePairedEventHandler } from '@/iam/application/events/pos-device-paired-event-handler';
import { PosDeviceRevokedEventHandler } from '@/iam/application/events/pos-device-revoked-event-handler';
import { PosDeviceUnpairedEventHandler } from '@/iam/application/events/pos-device-unpaired-event-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type {
  DeviceProvisioningFulfilledPayload,
  DeviceProvisioningRequestedPayload,
  PosDevicePairedPayload,
  PosDeviceRevokedPayload,
  PosDeviceUnpairedPayload,
} from '@/iam/domain/iam-events';
import { FakeDevDevicePairingOtpAdapter } from '@/iam/infrastructure/fake-otp-adapter';
import { PosDeviceController } from '@/iam/services/devices/pos-device-controller';

// Type-safe CQRS contract declarations for POS terminal gate, OTP pairing & provisioning
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    RequestDevicePairing: CommandSpec<
      RequestDevicePairingCommand,
      Result<RequestDevicePairingResult>
    >;
    VerifyDevicePairingOtp: CommandSpec<
      VerifyDevicePairingOtpCommand,
      Result<VerifyDevicePairingOtpResult>
    >;
    RevokePosDevice: CommandSpec<RevokePosDeviceCommand, Result<void>>;
    UnpairPosDevice: CommandSpec<UnpairPosDeviceCommand, Result<void>>;
    CreateDeviceProvisioningRequest: CommandSpec<
      CreateDeviceProvisioningRequestCommand,
      Result<CreateDeviceProvisioningRequestResult>
    >;
    FulfillDeviceProvisioningRequest: CommandSpec<
      FulfillDeviceProvisioningRequestCommand,
      Result<FulfillDeviceProvisioningResult>
    >;
  }

  interface AppQueryMap {
    ResolveDeviceContext: QuerySpec<ResolveDeviceContextQuery, ResolvedDeviceGateStatus>;
    CheckStationAvailability: QuerySpec<CheckStationAvailabilityQuery, StationAvailabilityDto>;
    ListBranchDevices: QuerySpec<ListBranchDevicesQuery, PosDeviceSummaryDto[]>;
    ListDeviceProvisioningRequests: QuerySpec<
      ListDeviceProvisioningRequestsQuery,
      DeviceProvisioningRequestDto[]
    >;
  }
}

const IAM_DEVICES_TOKENS = {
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
  LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER: 'listDeviceProvisioningRequestsQueryHandler',
  CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER: 'createDeviceProvisioningRequestCommandHandler',
  FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER: 'fulfillDeviceProvisioningRequestCommandHandler',
  DEVICE_CONTROLLER: 'posDeviceController',
} as const;

export type IamDevicesProvides = {
  devicePairingOtpAdapter: Spec<FakeDevDevicePairingOtpAdapter, 'singleton'>;
  posDevicePairedEventHandler: Spec<PosDevicePairedEventHandler, 'singleton'>;
  posDeviceRevokedEventHandler: Spec<PosDeviceRevokedEventHandler, 'singleton'>;
  posDeviceUnpairedEventHandler: Spec<PosDeviceUnpairedEventHandler, 'singleton'>;
  deviceProvisioningRequestedEventHandler: Spec<
    DeviceProvisioningRequestedEventHandler,
    'singleton'
  >;
  deviceProvisioningFulfilledEventHandler: Spec<
    DeviceProvisioningFulfilledEventHandler,
    'singleton'
  >;
  resolveDeviceContextQueryHandler: Spec<ResolveDeviceContextQueryHandler, 'singleton'>;
  checkStationAvailabilityQueryHandler: Spec<CheckStationAvailabilityQueryHandler, 'singleton'>;
  listBranchDevicesQueryHandler: WithRequirements<
    Spec<ListBranchDevicesQueryHandler, 'scoped'>,
    'request'
  >;
  requestDevicePairingCommandHandler: Spec<RequestDevicePairingCommandHandler, 'singleton'>;
  verifyDevicePairingOtpCommandHandler: Spec<VerifyDevicePairingOtpCommandHandler, 'singleton'>;
  revokePosDeviceCommandHandler: WithRequirements<
    Spec<RevokePosDeviceCommandHandler, 'scoped'>,
    'request'
  >;
  unpairPosDeviceCommandHandler: WithRequirements<
    Spec<UnpairPosDeviceCommandHandler, 'scoped'>,
    'request'
  >;
  listDeviceProvisioningRequestsQueryHandler: WithRequirements<
    Spec<ListDeviceProvisioningRequestsQueryHandler, 'scoped'>,
    'request'
  >;
  createDeviceProvisioningRequestCommandHandler: WithRequirements<
    Spec<CreateDeviceProvisioningRequestCommandHandler, 'scoped'>,
    'request'
  >;
  fulfillDeviceProvisioningRequestCommandHandler: WithRequirements<
    Spec<FulfillDeviceProvisioningRequestCommandHandler, 'scoped'>,
    'request'
  >;
  posDeviceController: WithRequirements<Spec<PosDeviceController, 'scoped'>, 'log' | 'request'>;
};

// Registers OTP adapter, device/provisioning EventHandlers, handlers, and PosDeviceController
export function registerIamDevicesBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamDevicesProvides> {
  return container
    .registerClass(
      IAM_DEVICES_TOKENS.OTP_ADAPTER,
      FakeDevDevicePairingOtpAdapter,
      [
        CORE_TOKENS.ENV,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.POS_DEVICE_PAIRED_EVENT_HANDLER,
      PosDevicePairedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.POS_DEVICE_REVOKED_EVENT_HANDLER,
      PosDeviceRevokedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.POS_DEVICE_UNPAIRED_EVENT_HANDLER,
      PosDeviceUnpairedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.DEVICE_PROVISIONING_REQUESTED_EVENT_HANDLER,
      DeviceProvisioningRequestedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.DEVICE_PROVISIONING_FULFILLED_EVENT_HANDLER,
      DeviceProvisioningFulfilledEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.RESOLVE_DEVICE_CONTEXT_HANDLER,
      ResolveDeviceContextQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        IAM_AUTH_TOKENS.AUTH_REPO,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.CHECK_STATION_AVAILABILITY_HANDLER,
      CheckStationAvailabilityQueryHandler,
      [
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.LIST_BRANCH_DEVICES_HANDLER,
      ListBranchDevicesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
        IAM_AUTH_TOKENS.ACTIVE_STAFF_TRACKER,
      ],
      'scoped',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.REQUEST_DEVICE_PAIRING_HANDLER,
      RequestDevicePairingCommandHandler,
      [
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_AUTH_TOKENS.ROLE_PERMISSION_CACHE,
        IAM_DEVICES_TOKENS.OTP_ADAPTER,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.VERIFY_DEVICE_PAIRING_OTP_HANDLER,
      VerifyDevicePairingOtpCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        IAM_AUTH_TOKENS.CREDENTIAL_CRYPTO,
        CORE_TOKENS.REDIS,
      ],
      'singleton',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.REVOKE_POS_DEVICE_HANDLER,
      RevokePosDeviceCommandHandler,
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
      IAM_DEVICES_TOKENS.UNPAIR_POS_DEVICE_HANDLER,
      UnpairPosDeviceCommandHandler,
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
      IAM_DEVICES_TOKENS.LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER,
      ListDeviceProvisioningRequestsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER,
      CreateDeviceProvisioningRequestCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_DEVICES_TOKENS.FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER,
      FulfillDeviceProvisioningRequestCommandHandler,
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
      IAM_DEVICES_TOKENS.DEVICE_CONTROLLER,
      PosDeviceController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
        CORE_TOKENS.REQUEST,
        IAM_AUTH_TOKENS.ACTIVE_STAFF_TRACKER,
        IAM_AUTH_TOKENS.LOOKUP_ADAPTER,
      ],
      'scoped',
    );
}

// Wires terminal pairing, revocation & provisioning commands onto CommandBus
export function registerIamDevicesCommands(
  c: ContextResolver<InferContextResolved<IamDevicesProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'RequestDevicePairing',
    c.get(IAM_DEVICES_TOKENS.REQUEST_DEVICE_PAIRING_HANDLER),
  );
  commandBus.register(
    'VerifyDevicePairingOtp',
    c.get(IAM_DEVICES_TOKENS.VERIFY_DEVICE_PAIRING_OTP_HANDLER),
  );
  commandBus.register('RevokePosDevice', c.get(IAM_DEVICES_TOKENS.REVOKE_POS_DEVICE_HANDLER), {
    requiredPermission: 'pos:devices:pair',
  });
  commandBus.register('UnpairPosDevice', c.get(IAM_DEVICES_TOKENS.UNPAIR_POS_DEVICE_HANDLER), {
    requiredPermission: 'pos:devices:pair',
  });
  commandBus.register(
    'CreateDeviceProvisioningRequest',
    c.get(IAM_DEVICES_TOKENS.CREATE_DEVICE_PROVISIONING_REQUEST_HANDLER),
    {
      requiredPermission: 'pos:devices:pair',
    },
  );
  commandBus.register(
    'FulfillDeviceProvisioningRequest',
    c.get(IAM_DEVICES_TOKENS.FULFILL_DEVICE_PROVISIONING_REQUEST_HANDLER),
    {
      requiredPermission: 'platform:devices:provision',
    },
  );
}

// Wires device gate & provisioning queries onto QueryBus
export function registerIamDevicesQueries(
  c: ContextResolver<InferContextResolved<IamDevicesProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'ResolveDeviceContext',
    c.get(IAM_DEVICES_TOKENS.RESOLVE_DEVICE_CONTEXT_HANDLER),
  );
  queryBus.register(
    'CheckStationAvailability',
    c.get(IAM_DEVICES_TOKENS.CHECK_STATION_AVAILABILITY_HANDLER),
  );
  queryBus.register('ListBranchDevices', c.get(IAM_DEVICES_TOKENS.LIST_BRANCH_DEVICES_HANDLER), {
    requiredPermission: 'pos:devices:pair',
  });
  queryBus.register(
    'ListDeviceProvisioningRequests',
    c.get(IAM_DEVICES_TOKENS.LIST_DEVICE_PROVISIONING_REQUESTS_HANDLER),
  );
}

// Subscribes POS device & hardware provisioning read-model EventHandlers on EventBus
export function registerIamDevicesSubscribers(
  scope: ContextResolver<InferContextResolved<IamDevicesProvides>>,
  bus: InMemoryEventBus,
): void {
  bus.subscribe('PosDevicePaired', (event) =>
    scope
      .get(IAM_DEVICES_TOKENS.POS_DEVICE_PAIRED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosDevicePairedPayload>),
  );
  bus.subscribe('PosDeviceRevoked', (event) =>
    scope
      .get(IAM_DEVICES_TOKENS.POS_DEVICE_REVOKED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosDeviceRevokedPayload>),
  );
  bus.subscribe('PosDeviceUnpaired', (event) =>
    scope
      .get(IAM_DEVICES_TOKENS.POS_DEVICE_UNPAIRED_EVENT_HANDLER)
      .execute(event as DomainEvent<PosDeviceUnpairedPayload>),
  );
  bus.subscribe('DeviceProvisioningRequested', (event) =>
    scope
      .get(IAM_DEVICES_TOKENS.DEVICE_PROVISIONING_REQUESTED_EVENT_HANDLER)
      .execute(event as DomainEvent<DeviceProvisioningRequestedPayload>),
  );
  bus.subscribe('DeviceProvisioningFulfilled', (event) =>
    scope
      .get(IAM_DEVICES_TOKENS.DEVICE_PROVISIONING_FULFILLED_EVENT_HANDLER)
      .execute(event as DomainEvent<DeviceProvisioningFulfilledPayload>),
  );
}
