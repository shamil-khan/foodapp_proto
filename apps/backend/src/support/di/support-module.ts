import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { defineBoundedContext } from '@/core/di/bounded-context';
import { CORE_TOKENS } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import { SupportTicketApprovedEventHandler } from '@/support/application/events/support-ticket-approved-event-handler';
import { SupportTicketRevokedEventHandler } from '@/support/application/events/support-ticket-revoked-event-handler';
import type { SupportAccessPort } from '@/support/application/support-access-port';
import { supportElevationMiddleware } from '@/support/application/support-elevation-middleware';
import {
  type CreateApprovedSupportTicketCommand,
  CreateApprovedSupportTicketCommandHandler,
  type CreateApprovedSupportTicketResultDto,
} from '@/support/application/tickets/create-approved-support-ticket-command';
import {
  type ListBrandSupportTicketsQuery,
  ListBrandSupportTicketsQueryHandler,
} from '@/support/application/tickets/list-brand-support-tickets-query';
import {
  type RevokeSupportTicketCommand,
  RevokeSupportTicketCommandHandler,
} from '@/support/application/tickets/revoke-support-ticket-command';
import type { SupportTicketRecord } from '@/support/domain/support-ticket';
import type {
  SupportTicketApprovedPayload,
  SupportTicketRevokedPayload,
} from '@/support/domain/support-ticket-aggregate';
import { SupportAccessAdapter } from '@/support/infrastructure/support-access-adapter';
import { SupportController } from '@/support/services/support-controller';
import { supportRoutes } from '@/support/services/support-routes';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreateApprovedSupportTicket: CommandSpec<
      CreateApprovedSupportTicketCommand,
      Result<CreateApprovedSupportTicketResultDto>
    >;
    RevokeSupportTicket: CommandSpec<RevokeSupportTicketCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListBrandSupportTickets: QuerySpec<
      ListBrandSupportTicketsQuery,
      readonly SupportTicketRecord[]
    >;
  }
}

const SUPPORT_TOKENS = {
  ACCESS_PORT: 'supportAccessPort',
  TICKET_APPROVED_EVENT_HANDLER: 'supportTicketApprovedEventHandler',
  TICKET_REVOKED_EVENT_HANDLER: 'supportTicketRevokedEventHandler',
  CREATE_TICKET_HANDLER: 'createApprovedSupportTicketCommandHandler',
  REVOKE_TICKET_HANDLER: 'revokeSupportTicketCommandHandler',
  LIST_TICKETS_HANDLER: 'listBrandSupportTicketsQueryHandler',
  CONTROLLER: 'supportController',
} as const;

type SupportProvides = {
  supportAccessPort: Spec<SupportAccessPort, 'singleton'>;
  supportTicketApprovedEventHandler: Spec<SupportTicketApprovedEventHandler, 'singleton'>;
  supportTicketRevokedEventHandler: Spec<SupportTicketRevokedEventHandler, 'singleton'>;
  createApprovedSupportTicketCommandHandler: WithRequirements<
    Spec<CreateApprovedSupportTicketCommandHandler, 'scoped'>,
    'request'
  >;
  revokeSupportTicketCommandHandler: WithRequirements<
    Spec<RevokeSupportTicketCommandHandler, 'scoped'>,
    'request'
  >;
  listBrandSupportTicketsQueryHandler: WithRequirements<
    Spec<ListBrandSupportTicketsQueryHandler, 'scoped'>,
    'request'
  >;
  supportController: WithRequirements<Spec<SupportController, 'scoped'>, 'log' | 'request'>;
};

export const supportModule = defineBoundedContext<SupportProvides>({
  name: 'Support',
  module: (container) =>
    container
      .registerClass(
        SUPPORT_TOKENS.ACCESS_PORT,
        SupportAccessAdapter,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        SUPPORT_TOKENS.TICKET_APPROVED_EVENT_HANDLER,
        SupportTicketApprovedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        SUPPORT_TOKENS.TICKET_REVOKED_EVENT_HANDLER,
        SupportTicketRevokedEventHandler,
        [
          CORE_TOKENS.UOW,
        ],
        'singleton',
      )
      .registerClass(
        SUPPORT_TOKENS.CREATE_TICKET_HANDLER,
        CreateApprovedSupportTicketCommandHandler,
        [
          CORE_TOKENS.COMMITTER,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        SUPPORT_TOKENS.REVOKE_TICKET_HANDLER,
        RevokeSupportTicketCommandHandler,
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
        SUPPORT_TOKENS.LIST_TICKETS_HANDLER,
        ListBrandSupportTicketsQueryHandler,
        [
          CORE_TOKENS.READ_REPO,
          CORE_TOKENS.AUTHZ,
        ],
        'scoped',
      )
      .registerClass(
        SUPPORT_TOKENS.CONTROLLER,
        SupportController,
        [
          CORE_TOKENS.COMMAND_BUS,
          CORE_TOKENS.QUERY_BUS,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      ),
  commands: (c, commandBus) => {
    commandBus.register(
      'CreateApprovedSupportTicket',
      c.get(SUPPORT_TOKENS.CREATE_TICKET_HANDLER),
      {
        requiredPermission: 'brand:support:authorize',
      },
    );
    commandBus.register('RevokeSupportTicket', c.get(SUPPORT_TOKENS.REVOKE_TICKET_HANDLER), {
      requiredPermission: 'brand:support:authorize',
    });
  },
  queries: (c, queryBus) => {
    queryBus.register('ListBrandSupportTickets', c.get(SUPPORT_TOKENS.LIST_TICKETS_HANDLER), {
      requiredPermission: 'brand:support:authorize',
    });
  },
  subscribers: (scope, bus) => {
    bus.subscribe('SupportTicketApproved', (event) =>
      scope
        .get(SUPPORT_TOKENS.TICKET_APPROVED_EVENT_HANDLER)
        .execute(event as DomainEvent<SupportTicketApprovedPayload>),
    );
    bus.subscribe('SupportTicketRevoked', (event) =>
      scope
        .get(SUPPORT_TOKENS.TICKET_REVOKED_EVENT_HANDLER)
        .execute(event as DomainEvent<SupportTicketRevokedPayload>),
    );
  },
  middlewares: () => [
    supportElevationMiddleware(),
  ],
  routes: () => [
    {
      basePath: '/api/pos/support-tickets',
      router: supportRoutes,
    },
  ],
});
