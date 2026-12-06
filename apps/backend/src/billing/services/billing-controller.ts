import type { Context } from 'hono';
import type { BrandBillingSummaryDto } from '@/billing/application/queries';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError, type Result } from '@/core/domain/result';

function mapBillingError(c: Context<AppEnv>, error: DomainError) {
  const payload = {
    code: error.code,
    error: error.message,
  };
  if (error.statusCode === 401) return c.json(payload, 401);
  if (error.statusCode === 403) return c.json(payload, 403);
  if (error.statusCode === 404) return c.json(payload, 404);
  if (error.statusCode === 409) return c.json(payload, 409);
  return c.json(payload, 400);
}

export class BillingController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async getMerchantBilling(
    c: Context<AppEnv>,
    query: {
      brandId?: string;
    },
  ) {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    try {
      const summary = await this.queryBus.ask<BrandBillingSummaryDto>('GetBrandBilling', {
        brandId,
      });
      return c.json(summary as unknown as Record<string, unknown>, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapBillingError(c, error);
      throw error;
    }
  }

  async refundOrder(
    c: Context<AppEnv>,
    body: {
      orderId: string;
      amount: string;
      reason: string;
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          refundReference: string;
        },
        DomainError
      >
    >('RefundOrder', body);
    if (!res.ok) return mapBillingError(c, res.error);
    return c.json(res.value, 200);
  }

  async settleMerchant(
    c: Context<AppEnv>,
    params: {
      brandId: string;
    },
    body: {
      applyLoyaltyOffset?: boolean;
      markPaidReference?: string;
    },
  ) {
    const res = await this.commandBus.dispatch<
      Result<
        {
          settlementId: string;
          netPayout: string;
        },
        DomainError
      >
    >('SettleMerchant', {
      brandId: params.brandId,
      ...body,
    });
    if (!res.ok) return mapBillingError(c, res.error);
    return c.json(res.value, 201);
  }
}
