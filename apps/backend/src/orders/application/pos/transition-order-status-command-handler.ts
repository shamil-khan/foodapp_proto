import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { DeliveryProviderPort } from '@/orders/application/delivery-provider-port';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type { OrderStatus } from '@/orders/domain/order-events';
import type { OrderLookupAdapter } from '@/orders/infrastructure/order-lookup-adapter';

export interface TransitionOrderStatusResultDto {
  readonly orderId: string;
  readonly status: OrderStatus;
  readonly rowVersion: number;
  readonly externalDeliveryId?: string;
}

export interface TransitionOrderStatusCommand extends Command<TransitionOrderStatusResultDto> {
  readonly orderId: string;
  readonly toStatus: OrderStatus;
  readonly expectedRowVersion?: number;
  readonly reason?: string;
}

// Advances or cancels/rejects an order using its branch state machine and dispatches 3PL courier jobs when needed
export class TransitionOrderStatusCommandHandler
  implements CommandHandler<TransitionOrderStatusCommand, TransitionOrderStatusResultDto>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: OrderLookupAdapter;
  private readonly deliveryProvider: DeliveryProviderPort;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: OrderLookupAdapter,
    deliveryProvider: DeliveryProviderPort,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.deliveryProvider = deliveryProvider;
    this.authz = authz;
    this.request = request;
  }

  private authorizeTransition(order: OrderAggregate, toStatus: OrderStatus): Result<void> {
    if (this.request.actorSource === 'ANONYMOUS') {
      return err(new DomainError('UNAUTHORIZED', 'Authentication required.', 401));
    }
    if (this.request.actorSource === 'CUSTOMER') {
      if (order.snapshot.customerId !== this.request.actorId || toStatus !== 'CANCELLED') {
        return err(
          new DomainError('FORBIDDEN', 'Customers may only cancel their own active orders.', 403),
        );
      }
      return ok(undefined);
    }
    const requiredPerm =
      toStatus === 'CANCELLED' || toStatus === 'REJECTED'
        ? 'orders:order:cancel'
        : 'orders:order:transition';
    if (this.request.actorSource === 'PLATFORM_STAFF') {
      return this.authz.assertBranchAccess(
        order.snapshot.branchId,
        requiredPerm,
        'platform:support:branch-override',
      );
    }
    return this.authz.assertBranchAccess(order.snapshot.branchId, requiredPerm);
  }

  private async dispatchExternalCourierIfNeeded(
    order: OrderAggregate,
    toStatus: OrderStatus,
  ): Promise<{
    deliveryProviderCode?: string;
    externalDeliveryId?: string;
    providerPayloadSnapshot?: Record<string, unknown>;
  }> {
    if (
      toStatus !== 'OUT_FOR_DELIVERY' ||
      order.snapshot.orderSource !== 'ONLINE_DELIVERY' ||
      order.snapshot.externalDeliveryId
    ) {
      return {};
    }

    const branch = await this.lookup.findBranchPolicy(order.snapshot.branchId);
    if (branch?.deliveryMode !== 'EXTERNAL_3PL') {
      return {};
    }

    const dispatch = await this.deliveryProvider.createDeliveryJob({
      orderId: order.id,
      branchId: branch.id,
      branchPostcodeSector: branch.postcodeSector,
      dropoffPostcodeSector: branch.postcodeSector,
      dropoffAddress: 'Customer Verified Address',
      customerName: 'Storefront Customer',
      customerPhone: '+447700900001',
    });

    return {
      deliveryProviderCode: dispatch.providerCode,
      externalDeliveryId: dispatch.externalDeliveryId,
      providerPayloadSnapshot: dispatch.rawResponse,
    };
  }

  async execute(
    cmd: TransitionOrderStatusCommand,
  ): Promise<Result<TransitionOrderStatusResultDto>> {
    const order = await this.rehydrator.rehydrate(cmd.orderId, OrderAggregate.empty);
    if (!order) return err(new DomainError('ORDER_NOT_FOUND', 'Order not found.', 404));

    const authCheck = this.authorizeTransition(order, cmd.toStatus);
    if (!authCheck.ok) return authCheck;

    const courierMeta = await this.dispatchExternalCourierIfNeeded(order, cmd.toStatus);

    const res = order.transitionTo(
      cmd.toStatus,
      {
        expectedRowVersion: cmd.expectedRowVersion,
        reason: cmd.reason,
        deliveryProviderCode: courierMeta.deliveryProviderCode,
        externalDeliveryId: courierMeta.externalDeliveryId,
        providerPayloadSnapshot: courierMeta.providerPayloadSnapshot,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: order.snapshot.brandId,
      },
    );
    if (!res.ok) return res;

    await this.committer.commit(order);
    return ok({
      orderId: order.id,
      status: order.snapshot.status,
      rowVersion: order.version,
      externalDeliveryId: order.snapshot.externalDeliveryId,
    });
  }
}
