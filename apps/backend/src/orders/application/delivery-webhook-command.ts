import type { RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { DeliveryProviderPort } from '@/orders/application/delivery-provider-port';
import type { OrderStatus } from '@/orders/domain/order-events';
import type { OrderRepository } from '@/orders/infrastructure/order-repository';

export interface ProcessDeliveryWebhookCommand
  extends Command<
    Result<{
      readonly acknowledged: true;
      readonly orderId: string;
      readonly status: OrderStatus;
    }>
  > {
  readonly provider: string;
  readonly headers: Record<string, string | undefined>;
  readonly rawBody: string;
}

/**
 * Verifies inbound 3PL courier webhook HMAC signatures, transitions the target
 * OrderAggregate via its assigned state machine, and persists + publishes events post-commit.
 */
export class ProcessDeliveryWebhookHandler
  implements
    CommandHandler<
      ProcessDeliveryWebhookCommand,
      Result<{
        readonly acknowledged: true;
        readonly orderId: string;
        readonly status: OrderStatus;
      }>
    >
{
  private readonly orderRepo: OrderRepository;
  private readonly deliveryProvider: DeliveryProviderPort;
  private readonly request: RequestContext;

  constructor(
    orderRepo: OrderRepository,
    deliveryProvider: DeliveryProviderPort,
    request: RequestContext,
  ) {
    this.orderRepo = orderRepo;
    this.deliveryProvider = deliveryProvider;
    this.request = request;
  }

  async execute(cmd: ProcessDeliveryWebhookCommand): Promise<
    Result<{
      readonly acknowledged: true;
      readonly orderId: string;
      readonly status: OrderStatus;
    }>
  > {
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

    const order = await this.orderRepo.findById(parsed.orderId, {
      bypassTenantScope: true,
    });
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
      await this.orderRepo.save(order);
    }

    return ok({
      acknowledged: true as const,
      orderId: order.id,
      status: order.snapshot.status,
    });
  }
}
