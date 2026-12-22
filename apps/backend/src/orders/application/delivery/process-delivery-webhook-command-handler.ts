import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { DeliveryProviderPort } from '@/orders/application/delivery-provider-port';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type { OrderStatus } from '@/orders/domain/order-events';

export interface ProcessDeliveryWebhookResultDto {
  readonly acknowledged: true;
  readonly orderId: string;
  readonly status: OrderStatus;
}

export interface ProcessDeliveryWebhookCommand extends Command<ProcessDeliveryWebhookResultDto> {
  readonly provider: string;
  readonly headers: Record<string, string | undefined>;
  readonly rawBody: string;
}

// Verifies inbound 3PL courier webhook HMAC signatures, transitions OrderAggregate, and commits events
export class ProcessDeliveryWebhookCommandHandler
  implements CommandHandler<ProcessDeliveryWebhookCommand, ProcessDeliveryWebhookResultDto>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly deliveryProvider: DeliveryProviderPort;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    deliveryProvider: DeliveryProviderPort,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.deliveryProvider = deliveryProvider;
    this.request = request;
  }

  async execute(
    cmd: ProcessDeliveryWebhookCommand,
  ): Promise<Result<ProcessDeliveryWebhookResultDto>> {
    if (!cmd.headers['x-webhook-signature']) {
      return err(
        new DomainError('UNAUTHORIZED_WEBHOOK', 'Missing x-webhook-signature header.', 401),
      );
    }

    const parsed = await this.deliveryProvider.parseWebhook(cmd.headers, cmd.rawBody);
    if (!parsed) {
      return err(
        new DomainError('INVALID_WEBHOOK', 'Invalid webhook signature or courier payload.', 401),
      );
    }

    const order = await this.rehydrator.rehydrate(parsed.orderId, OrderAggregate.empty);
    if (!order) {
      return err(new DomainError('ORDER_NOT_FOUND', 'Target order not found', 404));
    }

    if (parsed.mappedOrderStatus && order.snapshot.status !== parsed.mappedOrderStatus) {
      const trans = order.transitionTo(
        parsed.mappedOrderStatus,
        {
          reason: `Courier ${cmd.provider}: ${parsed.courierEventType}`,
          deliveryProviderCode: cmd.provider,
          externalDeliveryId: parsed.externalDeliveryId,
          providerPayloadSnapshot: parsed.rawPayload,
        },
        {
          requestId: this.request.requestId,
          actorId: this.request.actorId,
          brandId: order.snapshot.brandId,
        },
      );
      if (!trans.ok) return trans;
      await this.committer.commit(order);
    }

    return ok({
      acknowledged: true as const,
      orderId: order.id,
      status: order.snapshot.status,
    });
  }
}
