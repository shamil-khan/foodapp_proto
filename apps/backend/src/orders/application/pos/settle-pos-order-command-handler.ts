import Decimal from 'decimal.js';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type { OrderPaymentMode } from '@/orders/domain/order-events';

export interface SettlePosOrderCommand extends Command {
  readonly orderId: string;
  readonly paymentMethod: OrderPaymentMode;
  readonly tipAmount: number;
  readonly expectedRowVersion?: number;
}

// Settles an open POS order bill with tip and emits OrderSettled for double-entry accounting
export class SettlePosOrderCommandHandler implements CommandHandler<SettlePosOrderCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SettlePosOrderCommand): Promise<Result<void>> {
    const order = await this.rehydrator.rehydrate(cmd.orderId, OrderAggregate.empty);
    if (!order) {
      return err(new DomainError('ORDER_NOT_FOUND', `Order ${cmd.orderId} not found.`, 404));
    }

    const access = this.authz.assertBranchAccess(order.snapshot.branchId, 'orders:order:settle');
    if (!access.ok) return access;

    const settleRes = order.settleBill(
      {
        paymentMethod: cmd.paymentMethod,
        tipAmount: new Decimal(cmd.tipAmount ?? 0),
        expectedRowVersion: cmd.expectedRowVersion,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: order.snapshot.brandId,
      },
    );
    if (!settleRes.ok) return settleRes;

    await this.committer.commit(order);
    return ok(undefined);
  }
}
