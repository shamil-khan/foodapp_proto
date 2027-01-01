import * as crypto from 'node:crypto';
import Decimal from 'decimal.js';
import type { RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { money, roundMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { CartLineInput, CartStorePort } from '@/orders/application/cart-service';
import {
  type BranchRuntimePolicy,
  validateChannelCapability,
} from '@/orders/application/order-pricing-helpers';
import type { OrderPaymentPort } from '@/orders/application/payment-port';
import { OrderAggregate } from '@/orders/domain/order-aggregate';
import type {
  OrderChannel,
  OrderLoyaltyScope,
  OrderPaymentMode,
  OrderStatus,
} from '@/orders/domain/order-events';
import type { OrderLookupAdapter } from '@/orders/infrastructure/order-lookup-adapter';

export interface CheckoutOrderResultDto {
  readonly orderId: string;
  readonly currencyCode: string;
  readonly status: OrderStatus;
  readonly totalAmount: string;
  readonly gatewayReference?: string;
}

export interface CheckoutOrderCommand extends Command<CheckoutOrderResultDto> {
  readonly branchId: string;
  readonly orderSource: OrderChannel;
  readonly paymentMethod: OrderPaymentMode;
  readonly paymentToken?: string;
  readonly promoCode?: string;
  readonly loyaltyPointsToRedeem?: number;
  readonly loyaltyWalletScope?: OrderLoyaltyScope;
  readonly idempotencyKey?: string;
  readonly items?: readonly CartLineInput[];
}

// Places an authoritative storefront order, captures online gateway payment, and clears the Redis cart
export class CheckoutOrderCommandHandler
  implements CommandHandler<CheckoutOrderCommand, CheckoutOrderResultDto>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: OrderLookupAdapter;
  private readonly cartStore: CartStorePort;
  private readonly gateway: OrderPaymentPort;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: OrderLookupAdapter,
    cartStore: CartStorePort,
    gateway: OrderPaymentPort,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.cartStore = cartStore;
    this.gateway = gateway;
    this.request = request;
  }

  private async assertCashCreditLimit(
    branch: BranchRuntimePolicy,
    paymentMethod: OrderPaymentMode,
  ): Promise<Result<void>> {
    if (paymentMethod !== 'CASH' && paymentMethod !== 'COD') return ok(undefined);
    const activeCashExposure = await this.lookup.getBranchActiveCashExposure(branch.id);
    if (activeCashExposure.gte(branch.maxReceivableCreditLimit)) {
      return err(
        new DomainError(
          'CASH_CREDIT_LIMIT_EXCEEDED',
          'Cash/COD temporarily unavailable while merchant commission receivable limit is exceeded.',
          403,
        ),
      );
    }
    return ok(undefined);
  }

  private async captureOnlinePayment(
    order: OrderAggregate,
    cmd: CheckoutOrderCommand,
    brandId: string,
  ): Promise<Result<string | undefined>> {
    if (cmd.paymentMethod !== 'ONLINE_GATEWAY' || !money(order.snapshot.totalAmount).gt(0)) {
      return ok(undefined);
    }

    const charge = await this.gateway.captureCharge({
      orderId: order.id,
      amount: money(order.snapshot.totalAmount),
      currency: order.snapshot.currencyCode,
      paymentToken: cmd.paymentToken ?? 'tok_ok',
      idempotencyKey: cmd.idempotencyKey ?? order.id,
    });

    if (charge.status !== 'CAPTURED') {
      order.cancelOrReject('CANCELLED', charge.message, {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      });
      await this.committer.commit(order);
      return err(
        new DomainError(
          charge.status === 'DECLINED' ? 'PAYMENT_DECLINED' : 'GATEWAY_TIMEOUT',
          charge.message,
          charge.status === 'DECLINED' ? 402 : 504,
        ),
      );
    }

    order.confirmOnlinePaymentCaptured(charge.providerReference, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId,
    });
    await this.committer.commit(order);
    return ok(charge.providerReference);
  }

  private async resolveCheckoutCart(
    branchId: string,
    cmdItems?: readonly CartLineInput[],
    cmdPromoCode?: string,
  ): Promise<
    Result<{
      readonly lines: readonly CartLineInput[];
      readonly promoCode?: string;
    }>
  > {
    const stored = await this.cartStore.getCart(this.request.actorId, branchId);
    const lines = cmdItems && cmdItems.length > 0 ? cmdItems : (stored?.lines ?? []);
    if (lines.length === 0) {
      return err(new DomainError('EMPTY_CART', 'Cart is empty.', 400));
    }
    return ok({
      lines,
      promoCode: cmdPromoCode ?? stored?.promoCode,
    });
  }

  private async assertCustomerExists(): Promise<Result<void>> {
    if (this.request.actorSource === 'ANONYMOUS') {
      return err(new DomainError('UNAUTHORIZED', 'Authenticated customer session required.', 401));
    }
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(
        new DomainError(
          'FORBIDDEN',
          'Business staff accounts cannot place storefront food orders.',
          403,
        ),
      );
    }
    const userExists = await this.lookup.customerExists(this.request.actorId);
    if (!userExists) {
      return err(
        new DomainError(
          'UNAUTHORIZED',
          'Customer session is no longer valid. Please sign in again.',
          401,
        ),
      );
    }
    return ok(undefined);
  }

  async execute(cmd: CheckoutOrderCommand): Promise<Result<CheckoutOrderResultDto>> {
    const authCheck = await this.assertCustomerExists();
    if (!authCheck.ok) return authCheck;

    const branch = await this.lookup.findBranchPolicy(cmd.branchId);
    if (!branch) return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));

    if (await this.lookup.hasActiveOrderBlockingHold(branch.brandId)) {
      return err(
        new DomainError(
          'BRAND_ORDER_HOLD_ACTIVE',
          'This merchant is temporarily unable to accept new orders due to an active compliance review.',
          403,
        ),
      );
    }

    const capCheck = validateChannelCapability(branch, cmd.orderSource, cmd.paymentMethod);
    if (!capCheck.ok) return capCheck;

    const creditCheck = await this.assertCashCreditLimit(branch, cmd.paymentMethod);
    if (!creditCheck.ok) return creditCheck;

    const cartRes = await this.resolveCheckoutCart(cmd.branchId, cmd.items, cmd.promoCode);
    if (!cartRes.ok) return cartRes;

    const hydrated = await this.lookup.hydrateStorefrontLines(branch, cartRes.value.lines);
    if (!hydrated.ok) return hydrated;

    const grossFood = hydrated.value.reduce((acc, l) => {
      const modSum = l.modifiers.reduce((mAcc, m) => mAcc.plus(m.extraPrice), new Decimal(0));
      return acc.plus(l.unitPrice.plus(modSum).mul(l.quantity));
    }, new Decimal(0));
    const promoRes = await this.lookup.evaluatePromo(
      branch.brandId,
      cartRes.value.promoCode,
      grossFood,
    );
    if (!promoRes.ok) return promoRes;

    const orderId = crypto.randomUUID();
    const pointsHeld = Math.max(0, cmd.loyaltyPointsToRedeem ?? 0);
    const loyaltyDiscount =
      pointsHeld > 0 ? roundMoney(new Decimal('0.01').mul(pointsHeld)) : new Decimal(0);
    const deliveryFee =
      cmd.orderSource === 'ONLINE_DELIVERY' ? new Decimal('2.99') : new Decimal(0);

    const aggRes = OrderAggregate.createOrder(
      orderId,
      {
        branchId: branch.id,
        brandId: branch.brandId,
        currencyCode: branch.currencyCode,
        customerId: this.request.actorId,
        orderSource: cmd.orderSource,
        stateMachineCode: branch.stateMachineCode,
        paymentMethod: cmd.paymentMethod,
        requiresOnlineCapture: cmd.paymentMethod === 'ONLINE_GATEWAY',
        idempotencyKey: cmd.idempotencyKey,
        lines: hydrated.value,
        promoDiscount: promoRes.value.promoDiscount,
        deliveryFee,
        loyaltyPointsHeld: pointsHeld,
        loyaltyWalletScope: pointsHeld > 0 ? (cmd.loyaltyWalletScope ?? 'PLATFORM') : undefined,
        loyaltyDiscount,
        allowLoyaltyEarn: promoRes.value.allowLoyaltyEarn,
        allowLoyaltyRedeem: promoRes.value.allowLoyaltyRedeem,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: branch.brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    const order = aggRes.value;
    await this.committer.commit(order);

    const gwRes = await this.captureOnlinePayment(order, cmd, branch.brandId);
    if (!gwRes.ok) return gwRes;

    await this.cartStore.clearCart(this.request.actorId, cmd.branchId);
    return ok({
      orderId,
      currencyCode: branch.currencyCode,
      status: order.snapshot.status,
      totalAmount: order.snapshot.totalAmount,
      gatewayReference: gwRes.value,
    });
  }
}
