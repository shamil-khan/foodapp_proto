import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';
import type { CustomerLoyaltySummaryDto } from '@/loyalty/application/wallet/get-customer-loyalty-query-handler';
import type { LoyaltyIssuerScope, LoyaltyProgramStatus } from '@/loyalty/domain/loyalty-events';

// HTTP adapter for customer loyalty wallet queries and platform/merchant governance commands
export class LoyaltyController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async getMyWallet(
    c: Context<AppEnv>,
    query: {
      scope?: LoyaltyIssuerScope;
      brandId?: string;
    },
  ) {
    try {
      const summary: CustomerLoyaltySummaryDto = await this.queryBus.ask('GetCustomerLoyalty', {
        userId: this.request.actorId,
        issuerScope: query.scope,
        brandId: query.brandId,
      });
      return c.json(summary, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async updateGovernance(
    c: Context<AppEnv>,
    body: {
      issuerScope: LoyaltyIssuerScope;
      brandId?: string | null;
      status: LoyaltyProgramStatus;
      freezeExpiry?: boolean;
      statusReason: string;
    },
  ) {
    const brandId = body.brandId ?? this.request.brandId;
    const res = await this.commandBus.dispatch('UpdateLoyaltyGovernance', {
      issuerScope: body.issuerScope,
      brandId,
      status: body.status,
      freezeExpiry: body.freezeExpiry,
      statusReason: body.statusReason,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(
      {
        success: true as const,
      },
      200,
    );
  }

  async auditEntry(
    c: Context<AppEnv>,
    params: {
      entryId: string;
    },
    body: {
      action: 'HOLD' | 'APPROVE' | 'REVOKE';
      reason: string;
    },
  ) {
    const res = await this.commandBus.dispatch('AuditLoyaltyEntry', {
      entryId: params.entryId,
      action: body.action,
      reason: body.reason,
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
