import * as crypto from 'node:crypto';
import { type BackendEnvConfig, env } from '@/config/env';
import type {
  DeliveryDispatchRequest,
  DeliveryDispatchResult,
  DeliveryProviderPort,
  NormalizedDeliveryWebhook,
} from '@/orders/application/delivery-provider-port';
import type { OrderStatus } from '@/orders/domain/order-events';

const COURIER_EVENT_MAP: Record<string, OrderStatus> = {
  COURIER_PICKED_UP: 'OUT_FOR_DELIVERY',
  IN_TRANSIT: 'OUT_FOR_DELIVERY',
  DELIVERED: 'COMPLETED',
  DELIVERY_FAILED: 'CANCELLED',
};

function getDeliveryWebhookSecret(config: BackendEnvConfig = env): string {
  return config.deliveryWebhookSecret;
}

export function signDeliveryWebhookPayload(rawBody: string): string {
  return crypto.createHmac('sha256', getDeliveryWebhookSecret()).update(rawBody).digest('hex');
}

function isValidWebhookSignature(rawBody: string, providedSig?: string): boolean {
  if (!providedSig) return false;
  const cleanSig = providedSig.trim().replace(/^sha256=/i, '');
  const expected = signDeliveryWebhookPayload(rawBody);
  const a = Buffer.from(cleanSig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Simulated 3PL courier adapter with HMAC-SHA256 webhook signature authentication
 * so unauthenticated callers cannot spoof courier delivery status transitions.
 */
export class SimulatedCourierAdapter implements DeliveryProviderPort {
  public readonly providerCode: string;
  private readonly config: BackendEnvConfig;

  constructor(config: BackendEnvConfig = env, providerCode = 'stuart') {
    this.config = config;
    this.providerCode = providerCode;
  }

  async createDeliveryJob(req: DeliveryDispatchRequest): Promise<DeliveryDispatchResult> {
    const jobId = `${this.providerCode}_job_${crypto.randomUUID().slice(0, 10)}`;
    const rawResponse: Record<string, unknown> = {
      jobId,
      provider: this.providerCode,
      orderId: req.orderId,
      pickupSector: req.branchPostcodeSector,
      dropoffSector: req.dropoffPostcodeSector,
      challenge25Required: Boolean(req.requiresAgeVerification),
      status: 'COURIER_ASSIGNED',
    };

    return {
      providerCode: this.providerCode,
      externalDeliveryId: jobId,
      trackingUrl: `${this.config.courierTrackingBaseUrl}/${this.providerCode}/${jobId}`,
      estimatedPickupMinutes: 12,
      rawResponse,
    };
  }

  async parseWebhook(
    headers: Record<string, string | undefined>,
    rawBody: string,
  ): Promise<NormalizedDeliveryWebhook | null> {
    if (!isValidWebhookSignature(rawBody, headers['x-webhook-signature'])) {
      return null;
    }

    try {
      const parsed = JSON.parse(rawBody) as Record<string, unknown>;
      const orderId = typeof parsed.orderId === 'string' ? parsed.orderId : '';
      const externalDeliveryId =
        typeof parsed.externalDeliveryId === 'string' ? parsed.externalDeliveryId : '';
      const courierEventType =
        typeof parsed.eventType === 'string' ? parsed.eventType.toUpperCase() : '';

      if (!orderId || !externalDeliveryId || !courierEventType) {
        return null;
      }

      return {
        providerCode: this.providerCode,
        externalDeliveryId,
        orderId,
        mappedOrderStatus: COURIER_EVENT_MAP[courierEventType],
        courierEventType,
        rawPayload: parsed,
      };
    } catch {
      return null;
    }
  }
}
