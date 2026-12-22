import type Decimal from 'decimal.js';

export interface GatewayChargeRequest {
  readonly orderId: string;
  readonly amount: Decimal;
  readonly currency: string;
  readonly paymentToken: string;
  readonly idempotencyKey: string;
}

export type GatewayChargeOutcome =
  | {
      readonly status: 'CAPTURED';
      readonly providerReference: string;
    }
  | {
      readonly status: 'DECLINED';
      readonly declineCode: string;
      readonly message: string;
    }
  | {
      readonly status: 'TIMEOUT';
      readonly message: string;
    };

export interface GatewayRefundRequest {
  readonly providerReference: string;
  readonly amount: Decimal;
  readonly reason: string;
}

export interface GatewayRefundOutcome {
  readonly status: 'REFUNDED' | 'FAILED';
  readonly refundReference: string;
}

export interface TerminalTapRequest {
  readonly terminalId: string;
  readonly orderId: string;
  readonly amount: Decimal;
  readonly authCode?: string;
}

export interface TerminalTapOutcome {
  readonly approved: boolean;
  readonly terminalTxRef: string;
}

export interface PaymentGatewayPort {
  readonly providerName: string;
  captureCharge(req: GatewayChargeRequest): Promise<GatewayChargeOutcome>;
  refundCharge(params: GatewayRefundRequest): Promise<GatewayRefundOutcome>;
}

export interface CardTerminalPort {
  recordTerminalTap(params: TerminalTapRequest): Promise<TerminalTapOutcome>;
}
