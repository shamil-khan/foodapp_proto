import type { Context } from 'hono';
import type { RefundOrderCommand } from '@/billing/application/refunds/refund-order-command-handler';
import type { BrandBillingSummaryDto } from '@/billing/application/settlement/get-brand-billing-query-handler';
import type { SettleMerchantCommand } from '@/billing/application/settlement/settle-merchant-command-handler';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import { mapDomainErrorToHttp } from '@/core/services/openapi-shared';

export interface GetMerchantBillingHttpQuery {
  readonly brandId?: string;
}

export interface SettleMerchantRouteParams {
  readonly brandId: string;
}

// Thin HTTP controller for double-entry ledger summaries, refunds, and B2B merchant settlements
export class BillingController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
  }

  async getMerchantBilling(c: Context<AppEnv>, query: GetMerchantBillingHttpQuery) {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    try {
      const summary: BrandBillingSummaryDto = await this.queryBus.ask('GetBrandBilling', {
        brandId,
      });
      return c.json(summary, 200);
    } catch (error) {
      if (error instanceof DomainError) return mapDomainErrorToHttp(c, error);
      throw error;
    }
  }

  async refundOrder(c: Context<AppEnv>, body: Omit<RefundOrderCommand, '_resultType'>) {
    const res = await this.commandBus.dispatch('RefundOrder', body);
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 200);
  }

  async settleMerchant(
    c: Context<AppEnv>,
    params: SettleMerchantRouteParams,
    body: Omit<SettleMerchantCommand, '_resultType' | 'brandId'>,
  ) {
    const res = await this.commandBus.dispatch('SettleMerchant', {
      brandId: params.brandId,
      applyLoyaltyOffset: body.applyLoyaltyOffset,
      markPaidReference: body.markPaidReference,
    });
    if (!res.ok) return mapDomainErrorToHttp(c, res.error);
    return c.json(res.value, 201);
  }
}
