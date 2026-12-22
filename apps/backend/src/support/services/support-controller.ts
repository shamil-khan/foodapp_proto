import type { PlatformSupportScope, SupportTicketStatus } from '@foodapp/db';
import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { SupportTicketRecord } from '@/support/domain/support-ticket';

export interface SupportTicketHttpDto {
  readonly id: string;
  readonly brandId: string;
  readonly branchId: string | null;
  readonly requestedByStaffId: string;
  readonly approvedByStaffId: string | null;
  readonly approvedAt: string | null;
  readonly assignedPlatformUserId: string | null;
  readonly scopePermission: string;
  readonly reason: string;
  readonly attachmentUrl: string | null;
  readonly attachmentNote: string | null;
  readonly status: SupportTicketStatus;
  readonly expiresAt: string;
}

export interface SupportTicketsListHttpDto {
  readonly tickets: SupportTicketHttpDto[];
}

// HTTP adapter for brand-authorized JIT support ticket approval, listing, and revocation
export class SupportController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async createTicket(
    c: Context<AppEnv>,
    body: {
      brandId?: string;
      branchId?: string | null;
      assignedPlatformUserId?: string | null;
      scopePermission: PlatformSupportScope;
      reason: string;
      attachmentUrl?: string | null;
      attachmentNote?: string | null;
      expiresInHours?: number;
    },
  ) {
    const brandId = body.brandId ?? this.request.brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }

    const res = await this.commandBus.dispatch('CreateApprovedSupportTicket', {
      brandId,
      branchId: body.branchId,
      assignedPlatformUserId: body.assignedPlatformUserId,
      scopePermission: body.scopePermission,
      reason: body.reason,
      attachmentUrl: body.attachmentUrl,
      attachmentNote: body.attachmentNote,
      expiresInHours: body.expiresInHours,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }

  async listTickets(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
    },
  ) {
    const brandId = query.brandId ?? this.request.brandId;
    if (!brandId) {
      return c.json(
        {
          code: 'MISSING_TENANT',
          error: 'brandId is required',
        },
        403,
      );
    }

    try {
      const tickets: readonly SupportTicketRecord[] = await this.queryBus.ask(
        'ListBrandSupportTickets',
        {
          brandId,
        },
      );
      const responseBody: SupportTicketsListHttpDto = {
        tickets: tickets.map((t) => ({
          id: t.id,
          brandId: t.brandId,
          branchId: t.branchId,
          requestedByStaffId: t.requestedByStaffId,
          approvedByStaffId: t.approvedByStaffId,
          approvedAt: t.approvedAt ? t.approvedAt.toISOString() : null,
          assignedPlatformUserId: t.assignedPlatformUserId,
          scopePermission: t.scopePermission,
          reason: t.reason,
          attachmentUrl: t.attachmentUrl,
          attachmentNote: t.attachmentNote,
          status: t.status,
          expiresAt: t.expiresAt.toISOString(),
        })),
      };
      return c.json(responseBody, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async revokeTicket(
    c: Context<AppEnv>,
    params: {
      ticketId: string;
    },
  ) {
    const res = await this.commandBus.dispatch('RevokeSupportTicket', {
      ticketId: params.ticketId,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }
}
