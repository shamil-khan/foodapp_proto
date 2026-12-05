import type { Spec, WithRequirements } from '@inferdi/inferdi';
import { CORE_TOKENS, defineBoundedContext } from '@/core/di/core-container';
import { supportElevationMiddleware } from '@/support/application/support-elevation-middleware';
import {
  CreateApprovedSupportTicketHandler,
  RevokeSupportTicketHandler,
} from '@/support/application/support-ticket-commands';
import { ListBrandSupportTicketsHandler } from '@/support/application/support-ticket-queries';
import { SupportTicketRepository } from '@/support/infrastructure/support-ticket-repository';
import { SupportController } from '@/support/services/support-controller';
import { supportRoutes } from '@/support/services/support-routes';

const SUPPORT_TOKENS = {
  REPO: 'supportTicketRepository',
  CREATE_TICKET_HANDLER: 'createApprovedSupportTicketHandler',
  REVOKE_TICKET_HANDLER: 'revokeSupportTicketHandler',
  LIST_TICKETS_HANDLER: 'listBrandSupportTicketsHandler',
  CONTROLLER: 'supportController',
} as const;

export type SupportProvides = {
  supportTicketRepository: WithRequirements<Spec<SupportTicketRepository, 'scoped'>, 'request'>;
  createApprovedSupportTicketHandler: WithRequirements<
    Spec<CreateApprovedSupportTicketHandler, 'scoped'>,
    'request'
  >;
  revokeSupportTicketHandler: WithRequirements<
    Spec<RevokeSupportTicketHandler, 'scoped'>,
    'request'
  >;
  listBrandSupportTicketsHandler: WithRequirements<
    Spec<ListBrandSupportTicketsHandler, 'scoped'>,
    'request'
  >;
  supportController: WithRequirements<Spec<SupportController, 'scoped'>, 'log' | 'request'>;
};

export type SupportResolved = {
  createApprovedSupportTicketHandler: CreateApprovedSupportTicketHandler;
  revokeSupportTicketHandler: RevokeSupportTicketHandler;
  listBrandSupportTicketsHandler: ListBrandSupportTicketsHandler;
};

export const supportModule = defineBoundedContext<SupportProvides, SupportResolved>({
  name: 'Support',
  commandDeps: [
    SUPPORT_TOKENS.CREATE_TICKET_HANDLER,
    SUPPORT_TOKENS.REVOKE_TICKET_HANDLER,
  ],
  queryDeps: [
    SUPPORT_TOKENS.LIST_TICKETS_HANDLER,
  ],
  module: (container) =>
    container
      .registerClass(
        SUPPORT_TOKENS.REPO,
        SupportTicketRepository,
        [
          CORE_TOKENS.UOW,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        SUPPORT_TOKENS.CREATE_TICKET_HANDLER,
        CreateApprovedSupportTicketHandler,
        [
          SUPPORT_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        SUPPORT_TOKENS.REVOKE_TICKET_HANDLER,
        RevokeSupportTicketHandler,
        [
          SUPPORT_TOKENS.REPO,
          CORE_TOKENS.AUTHZ,
          CORE_TOKENS.REQUEST,
        ],
        'scoped',
      )
      .registerClass(
        SUPPORT_TOKENS.LIST_TICKETS_HANDLER,
        ListBrandSupportTicketsHandler,
        [
          SUPPORT_TOKENS.REPO,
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
