import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CartLineInput } from '@/orders/application/cart-service';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type { OrderChannel } from '@/orders/domain/order-events';
import { type KdsTicketOutput, KdsTicketVisitor } from '@/orders/domain/order-visitor';
import type { OrderLookupAdapter } from '@/orders/infrastructure/order-lookup-adapter';

export interface PlacePosOrderResultDto {
  readonly orderId: string;
  readonly kdsTickets: KdsTicketOutput;
}

export interface PlacePosOrderCommand extends Command<PlacePosOrderResultDto> {
  readonly customerId?: string;
  readonly orderSource: OrderChannel;
  readonly items: readonly CartLineInput[];
}

// Places an in-store POS order and generates KDS kitchen/bar/pastry station slips
export class PlacePosOrderCommandHandler
  implements CommandHandler<PlacePosOrderCommand, PlacePosOrderResultDto>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: OrderLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: OrderLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: PlacePosOrderCommand): Promise<Result<PlacePosOrderResultDto>> {
    const branchId = this.request.branchId;
    if (!branchId) {
      return err(new DomainError('MISSING_BRANCH', 'Active branch session required.', 403));
    }
    if (cmd.orderSource === 'DINE_IN') {
      const modCheck = this.authz.assertModuleEnabled('ORDERS_DINE_IN');
      if (!modCheck.ok) return modCheck;
    }
    const requiredPermission =
      cmd.orderSource === 'DINE_IN' ? 'orders:dine-in:place' : 'orders:order:place';
    const access = this.authz.assertBranchAccess(branchId, requiredPermission);
    if (!access.ok) return access;

    const branch = await this.lookup.findBranchPolicy(branchId);
    if (!branch) return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));

    if (await this.lookup.hasActiveOrderBlockingHold(branch.brandId)) {
      return err(
        new DomainError(
          'BRAND_ORDER_HOLD_ACTIVE',
          'This brand is temporarily blocked from placing new orders due to an active compliance hold.',
          403,
        ),
      );
    }

    const hydrated = await this.lookup.hydrateStorefrontLines(branch, cmd.items);
    if (!hydrated.ok) return hydrated;

    const orderId = crypto.randomUUID();
    const aggRes = OrderAggregate.createOrder(
      orderId,
      {
        branchId: branch.id,
        brandId: branch.brandId,
        currencyCode: branch.currencyCode,
        customerId: cmd.customerId,
        orderSource: cmd.orderSource,
        stateMachineCode: branch.stateMachineCode,
        paymentMethod: 'CARD_TERMINAL',
        requiresOnlineCapture: false,
        lines: hydrated.value,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: branch.brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);
    const kdsTickets = aggRes.value.accept(new KdsTicketVisitor()) as KdsTicketOutput;
    return ok({
      orderId,
      kdsTickets,
    });
  }
}
