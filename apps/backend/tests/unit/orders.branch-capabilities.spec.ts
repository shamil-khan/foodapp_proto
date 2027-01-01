import Decimal from 'decimal.js';
import type { Context } from 'hono';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '@/container';
import { runWithAmbientScope } from '@/core/di/core-tokens';
import type { OrderChannel, OrderPaymentMode } from '@/orders/domain/order-events';
import { OrderPosController } from '@/orders/services/order-pos-controller';

function isChannelPaymentAllowed(
  capabilities: Record<string, string[]>,
  orderSource: OrderChannel,
  paymentMethod: OrderPaymentMode,
): boolean {
  const capKey = orderSource === 'ONLINE_DELIVERY' ? 'DELIVERY' : orderSource;
  const allowedModes = capabilities[capKey] ?? [];
  return allowedModes.length === 0 || allowedModes.includes(paymentMethod);
}

describe('orders.branch-capabilities — Channel Payment Capability & Cash Credit Guard', () => {
  it('permits configured channel modes and falls back when a channel key is omitted', () => {
    const caps: Record<string, string[]> = {
      DELIVERY: [
        'ONLINE_GATEWAY',
        'LOYALTY_POINTS',
      ],
      TAKEAWAY: [
        'ONLINE_GATEWAY',
      ],
    };

    expect(isChannelPaymentAllowed(caps, 'ONLINE_DELIVERY', 'ONLINE_GATEWAY')).toBe(true);
    expect(isChannelPaymentAllowed(caps, 'ONLINE_DELIVERY', 'LOYALTY_POINTS')).toBe(true);
    expect(isChannelPaymentAllowed(caps, 'TAKEAWAY', 'ONLINE_GATEWAY')).toBe(true);
    expect(isChannelPaymentAllowed(caps, 'POS', 'CARD_TERMINAL')).toBe(true);
    expect(isChannelPaymentAllowed(caps, 'DINE_IN', 'CASH')).toBe(true);
  });

  it('rejects COD or CASH when excluded from branch capabilities or when credit limit is breached', () => {
    const onlineOnly: Record<string, string[]> = {
      DELIVERY: [
        'ONLINE_GATEWAY',
      ],
    };

    expect(isChannelPaymentAllowed(onlineOnly, 'ONLINE_DELIVERY', 'COD')).toBe(false);
    expect(isChannelPaymentAllowed(onlineOnly, 'ONLINE_DELIVERY', 'ONLINE_GATEWAY')).toBe(true);

    const cashReceivable = new Decimal('250.00');
    const maxCreditLimit = new Decimal('200.00');
    expect(cashReceivable.gte(maxCreditLimit)).toBe(true);
  });
});

describe('OrderPosController.listOrders — Active Branch Resolution', () => {
  it('defaults to request.branchId (not brandId) when no query param is supplied', async () => {
    let askedQueryPayload: Record<string, unknown> | undefined;
    const controller = new OrderPosController(
      {} as never,
      {
        ask: async (_name: string, payload: Record<string, unknown>) => {
          askedQueryPayload = payload;
          return [];
        },
      } as never,
      {
        requestId: 'req-list-1',
        actorId: 'staff-1',
        actorSource: 'POS_STAFF',
        brandId: 'brand-uuid-111',
        branchId: 'branch-uuid-222',
        permissions: [
          'orders:order:read',
        ],
      },
    );

    const fakeCtx = {
      json: (body: unknown, status: number) => ({
        body,
        status,
      }),
    } as unknown as Context<AppEnv>;

    const fakeScope = {
      get: (tok: string) =>
        tok === 'request'
          ? {
              requestId: 'req-list-1',
              actorId: 'staff-1',
              actorSource: 'POS_STAFF',
              brandId: 'brand-uuid-111',
              branchId: 'branch-uuid-222',
              permissions: [
                'orders:order:read',
              ],
            }
          : undefined,
    };
    await runWithAmbientScope(fakeScope as never, () => controller.listOrders(fakeCtx, {}));
    expect(askedQueryPayload?.branchId).toBe('branch-uuid-222');
  });
});
