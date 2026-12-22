import * as crypto from 'node:crypto';
import type {
  CardTerminalPort,
  TerminalTapOutcome,
  TerminalTapRequest,
} from '@/billing/application/payment-gateway-port';

export class MockCardTerminalAdapter implements CardTerminalPort {
  async recordTerminalTap(params: TerminalTapRequest): Promise<TerminalTapOutcome> {
    if (params.authCode === 'DECLINE') {
      return {
        approved: false,
        terminalTxRef: '',
      };
    }
    const suffix = crypto.randomUUID().slice(0, 8).toUpperCase();
    return {
      approved: true,
      terminalTxRef: `PDQ-${params.terminalId}-${suffix}`,
    };
  }
}
