import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import {
  type CreateCustomerAddressCommand,
  CreateCustomerAddressCommandHandler,
  type CreateCustomerAddressResult,
} from '@/iam/application/customer/create-customer-address-command-handler';
import {
  type DeleteCustomerAddressCommand,
  DeleteCustomerAddressCommandHandler,
} from '@/iam/application/customer/delete-customer-address-command-handler';
import {
  type CustomerPreferencesSnapshotDto,
  type GetCustomerPreferencesQuery,
  GetCustomerPreferencesQueryHandler,
} from '@/iam/application/customer/get-customer-preferences-query-handler';
import {
  type IpGeoLocationDto,
  type ResolveIpGeoLocationQuery,
  ResolveIpGeoLocationQueryHandler,
} from '@/iam/application/customer/resolve-ip-geo-location-query-handler';
import {
  type SaveCustomerSearchCommand,
  SaveCustomerSearchCommandHandler,
} from '@/iam/application/customer/save-customer-search-command-handler';
import {
  type SyncGuestCustomerDataCommand,
  SyncGuestCustomerDataCommandHandler,
} from '@/iam/application/customer/sync-guest-customer-data-command-handler';
import {
  type ToggleCustomerFavoriteCommand,
  ToggleCustomerFavoriteCommandHandler,
  type ToggleCustomerFavoriteResult,
} from '@/iam/application/customer/toggle-customer-favorite-command-handler';
import { CustomerAddressDeletedEventHandler } from '@/iam/application/events/customer-address-deleted-event-handler';
import { CustomerAddressSavedEventHandler } from '@/iam/application/events/customer-address-saved-event-handler';
import { CustomerFavoriteToggledEventHandler } from '@/iam/application/events/customer-favorite-toggled-event-handler';
import { CustomerSearchSavedEventHandler } from '@/iam/application/events/customer-search-saved-event-handler';
import { IAM_AUTH_TOKENS, type IamAuthProvides } from '@/iam/di/slices/iam-auth-slice';
import type {
  CustomerAddressDeletedPayload,
  CustomerAddressSavedPayload,
  CustomerFavoriteToggledPayload,
  CustomerSearchSavedPayload,
} from '@/iam/domain/iam-events';
import { CustomerIamController } from '@/iam/services/customer/customer-iam-controller';

// Type-safe CQRS contract declarations for customer geolocation & saved preferences
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreateCustomerAddress: CommandSpec<
      CreateCustomerAddressCommand,
      Result<CreateCustomerAddressResult>
    >;
    DeleteCustomerAddress: CommandSpec<DeleteCustomerAddressCommand, Result<void>>;
    SaveCustomerSearch: CommandSpec<SaveCustomerSearchCommand, Result<void>>;
    ToggleCustomerFavorite: CommandSpec<
      ToggleCustomerFavoriteCommand,
      Result<ToggleCustomerFavoriteResult>
    >;
    SyncGuestCustomerData: CommandSpec<SyncGuestCustomerDataCommand, Result<void>>;
  }

  interface AppQueryMap {
    ResolveIpGeoLocation: QuerySpec<ResolveIpGeoLocationQuery, IpGeoLocationDto>;
    GetCustomerPreferences: QuerySpec<
      GetCustomerPreferencesQuery,
      Result<CustomerPreferencesSnapshotDto>
    >;
  }
}

const IAM_CUSTOMER_TOKENS = {
  CUSTOMER_ADDRESS_SAVED_EVENT_HANDLER: 'customerAddressSavedEventHandler',
  CUSTOMER_ADDRESS_DELETED_EVENT_HANDLER: 'customerAddressDeletedEventHandler',
  CUSTOMER_SEARCH_SAVED_EVENT_HANDLER: 'customerSearchSavedEventHandler',
  CUSTOMER_FAVORITE_TOGGLED_EVENT_HANDLER: 'customerFavoriteToggledEventHandler',
  RESOLVE_IP_GEO_HANDLER: 'resolveIpGeoLocationQueryHandler',
  GET_CUSTOMER_PREFERENCES_HANDLER: 'getCustomerPreferencesQueryHandler',
  CREATE_CUSTOMER_ADDRESS_HANDLER: 'createCustomerAddressCommandHandler',
  DELETE_CUSTOMER_ADDRESS_HANDLER: 'deleteCustomerAddressCommandHandler',
  SAVE_CUSTOMER_SEARCH_HANDLER: 'saveCustomerSearchCommandHandler',
  TOGGLE_CUSTOMER_FAVORITE_HANDLER: 'toggleCustomerFavoriteCommandHandler',
  SYNC_GUEST_CUSTOMER_DATA_HANDLER: 'syncGuestCustomerDataCommandHandler',
  CUSTOMER_CONTROLLER: 'customerIamController',
} as const;

export type IamCustomerProvides = {
  customerAddressSavedEventHandler: Spec<CustomerAddressSavedEventHandler, 'singleton'>;
  customerAddressDeletedEventHandler: Spec<CustomerAddressDeletedEventHandler, 'singleton'>;
  customerSearchSavedEventHandler: Spec<CustomerSearchSavedEventHandler, 'singleton'>;
  customerFavoriteToggledEventHandler: Spec<CustomerFavoriteToggledEventHandler, 'singleton'>;
  resolveIpGeoLocationQueryHandler: Spec<ResolveIpGeoLocationQueryHandler, 'singleton'>;
  getCustomerPreferencesQueryHandler: WithRequirements<
    Spec<GetCustomerPreferencesQueryHandler, 'scoped'>,
    'request'
  >;
  createCustomerAddressCommandHandler: WithRequirements<
    Spec<CreateCustomerAddressCommandHandler, 'scoped'>,
    'request'
  >;
  deleteCustomerAddressCommandHandler: WithRequirements<
    Spec<DeleteCustomerAddressCommandHandler, 'scoped'>,
    'request'
  >;
  saveCustomerSearchCommandHandler: WithRequirements<
    Spec<SaveCustomerSearchCommandHandler, 'scoped'>,
    'request'
  >;
  toggleCustomerFavoriteCommandHandler: WithRequirements<
    Spec<ToggleCustomerFavoriteCommandHandler, 'scoped'>,
    'request'
  >;
  syncGuestCustomerDataCommandHandler: WithRequirements<
    Spec<SyncGuestCustomerDataCommandHandler, 'scoped'>,
    'request'
  >;
  customerIamController: WithRequirements<Spec<CustomerIamController, 'scoped'>, 'log' | 'request'>;
};

// Registers customer preference EventHandlers, geo/preference handlers, and CustomerIamController
export function registerIamCustomerBindings(
  container: Container<CoreWithBusDeps & IamAuthProvides>,
): Container<CoreWithBusDeps & IamAuthProvides & IamCustomerProvides> {
  return container
    .registerClass(
      IAM_CUSTOMER_TOKENS.CUSTOMER_ADDRESS_SAVED_EVENT_HANDLER,
      CustomerAddressSavedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.CUSTOMER_ADDRESS_DELETED_EVENT_HANDLER,
      CustomerAddressDeletedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.CUSTOMER_SEARCH_SAVED_EVENT_HANDLER,
      CustomerSearchSavedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.CUSTOMER_FAVORITE_TOGGLED_EVENT_HANDLER,
      CustomerFavoriteToggledEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.RESOLVE_IP_GEO_HANDLER,
      ResolveIpGeoLocationQueryHandler,
      [],
      'singleton',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER,
      GetCustomerPreferencesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.CREATE_CUSTOMER_ADDRESS_HANDLER,
      CreateCustomerAddressCommandHandler,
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
      IAM_CUSTOMER_TOKENS.DELETE_CUSTOMER_ADDRESS_HANDLER,
      DeleteCustomerAddressCommandHandler,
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
      IAM_CUSTOMER_TOKENS.SAVE_CUSTOMER_SEARCH_HANDLER,
      SaveCustomerSearchCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      IAM_CUSTOMER_TOKENS.TOGGLE_CUSTOMER_FAVORITE_HANDLER,
      ToggleCustomerFavoriteCommandHandler,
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
      IAM_CUSTOMER_TOKENS.SYNC_GUEST_CUSTOMER_DATA_HANDLER,
      SyncGuestCustomerDataCommandHandler,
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
      IAM_CUSTOMER_TOKENS.CUSTOMER_CONTROLLER,
      CustomerIamController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
      ],
      'scoped',
    );
}

// Wires customer preference commands onto CommandBus
export function registerIamCustomerCommands(
  c: ContextResolver<InferContextResolved<IamCustomerProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'CreateCustomerAddress',
    c.get(IAM_CUSTOMER_TOKENS.CREATE_CUSTOMER_ADDRESS_HANDLER),
  );
  commandBus.register(
    'DeleteCustomerAddress',
    c.get(IAM_CUSTOMER_TOKENS.DELETE_CUSTOMER_ADDRESS_HANDLER),
  );
  commandBus.register(
    'SaveCustomerSearch',
    c.get(IAM_CUSTOMER_TOKENS.SAVE_CUSTOMER_SEARCH_HANDLER),
  );
  commandBus.register(
    'ToggleCustomerFavorite',
    c.get(IAM_CUSTOMER_TOKENS.TOGGLE_CUSTOMER_FAVORITE_HANDLER),
  );
  commandBus.register(
    'SyncGuestCustomerData',
    c.get(IAM_CUSTOMER_TOKENS.SYNC_GUEST_CUSTOMER_DATA_HANDLER),
  );
}

// Wires geolocation & customer preference queries onto QueryBus
export function registerIamCustomerQueries(
  c: ContextResolver<InferContextResolved<IamCustomerProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('ResolveIpGeoLocation', c.get(IAM_CUSTOMER_TOKENS.RESOLVE_IP_GEO_HANDLER));
  queryBus.register(
    'GetCustomerPreferences',
    c.get(IAM_CUSTOMER_TOKENS.GET_CUSTOMER_PREFERENCES_HANDLER),
  );
}

// Subscribes customer preference read-model EventHandlers on EventBus
export function registerIamCustomerSubscribers(
  scope: ContextResolver<InferContextResolved<IamCustomerProvides>>,
  bus: InMemoryEventBus,
): void {
  bus.subscribe('CustomerAddressSaved', (event) =>
    scope
      .get(IAM_CUSTOMER_TOKENS.CUSTOMER_ADDRESS_SAVED_EVENT_HANDLER)
      .execute(event as DomainEvent<CustomerAddressSavedPayload>),
  );
  bus.subscribe('CustomerAddressDeleted', (event) =>
    scope
      .get(IAM_CUSTOMER_TOKENS.CUSTOMER_ADDRESS_DELETED_EVENT_HANDLER)
      .execute(event as DomainEvent<CustomerAddressDeletedPayload>),
  );
  bus.subscribe('CustomerSearchSaved', (event) =>
    scope
      .get(IAM_CUSTOMER_TOKENS.CUSTOMER_SEARCH_SAVED_EVENT_HANDLER)
      .execute(event as DomainEvent<CustomerSearchSavedPayload>),
  );
  bus.subscribe('CustomerFavoriteToggled', (event) =>
    scope
      .get(IAM_CUSTOMER_TOKENS.CUSTOMER_FAVORITE_TOGGLED_EVENT_HANDLER)
      .execute(event as DomainEvent<CustomerFavoriteToggledPayload>),
  );
}
