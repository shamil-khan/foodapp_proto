import * as crypto from 'node:crypto';
import type Decimal from 'decimal.js';
import type {
  GatewayChargeOutcome,
  GatewayChargeRequest,
  PaymentGatewayPort,
} from '@/billing/application/payment-gateway-port';

/**
 * Deterministic payment gateway adapter for prototype & integration tests.
 * - `tok_decline` -> DECLINED
 * - `tok_timeout` -> TIMEOUT
 * - Any other token -> CAPTURED with deterministic providerReference
 */
export class DeterministicMockGateway implements PaymentGatewayPort {
  public readonly providerName = 'deterministic-mock-gateway';

  async captureCharge(req: GatewayChargeRequest): Promise<GatewayChargeOutcome> {
    if (req.paymentToken === 'tok_decline') {
      return {
        status: 'DECLINED',
        declineCode: 'INSUFFICIENT_FUNDS',
        message: 'Card issuer declined the transaction.',
      };
    }
    if (req.paymentToken === 'tok_timeout') {
      return {
        status: 'TIMEOUT',
        message: 'Upstream payment gateway timed out.',
      };
    }
    const hash = crypto
      .createHash('sha256')
      .update(`${req.orderId}:${req.idempotencyKey}`)
      .digest('hex')
      .slice(0, 16);
    return {
      status: 'CAPTURED',
      providerReference: `gw_${hash}`,
    };
  }

  async refundCharge(params: {
    readonly providerReference: string;
    readonly amount: Decimal;
    readonly reason: string;
  }): Promise<{
    readonly status: 'REFUNDED' | 'FAILED';
    readonly refundReference: string;
  }> {
    if (params.providerReference.includes('fail_refund')) {
      return {
        status: 'FAILED',
        refundReference: '',
      };
    }
    return {
      status: 'REFUNDED',
      refundReference: `rf_${crypto.randomUUID().slice(0, 12)}`,
    };
  }
}
