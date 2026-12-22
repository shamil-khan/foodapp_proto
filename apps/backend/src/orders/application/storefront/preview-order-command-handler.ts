import Decimal from 'decimal.js';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { formatMoney } from '@/core/domain/money';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { CartLineInput } from '@/orders/application/cart-service';
import {
  evaluatePromoCode,
  hydrateOrderLines,
  loadBranchPolicy,
} from '@/orders/application/order-pricing-helpers';
import { computeAuthoritativeLineSnapshots } from '@/orders/domain/order-aggregate';
import type { OrderChannel } from '@/orders/domain/order-events';

export interface PreviewOrderQuoteDto {
  readonly branchId: string;
  readonly currencyCode: string;
  readonly subtotal: string;
  readonly vatTotal: string;
  readonly deliveryFee: string;
  readonly promoDiscount: string;
  readonly totalAmount: string;
  readonly allowLoyaltyEarn: boolean;
  readonly allowLoyaltyRedeem: boolean;
}

export interface PreviewOrderCommand extends Command<PreviewOrderQuoteDto> {
  readonly branchId: string;
  readonly orderSource: OrderChannel;
  readonly promoCode?: string;
  readonly items: readonly CartLineInput[];
}

// Authoritatively calculates storefront item prices, promo discounts, delivery fees, and VAT
export class PreviewOrderCommandHandler
  implements CommandHandler<PreviewOrderCommand, PreviewOrderQuoteDto>
{
  private readonly readRepo: ReadRepository;

  constructor(readRepo: ReadRepository) {
    this.readRepo = readRepo;
  }

  async execute(cmd: PreviewOrderCommand): Promise<Result<PreviewOrderQuoteDto>> {
    const dbReaderAdapter = {
      queryOne: this.readRepo.findOne.bind(this.readRepo),
      queryMany: this.readRepo.findMany.bind(this.readRepo),
      exists: this.readRepo.exists.bind(this.readRepo),
    };
    const branch = await loadBranchPolicy(dbReaderAdapter, cmd.branchId);
    if (!branch) return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));

    const hydrated = await hydrateOrderLines(dbReaderAdapter, branch, cmd.items);
    if (!hydrated.ok) return hydrated;

    const grossFood = hydrated.value.reduce((acc, l) => {
      const modSum = l.modifiers.reduce((mAcc, m) => mAcc.plus(m.extraPrice), new Decimal(0));
      return acc.plus(l.unitPrice.plus(modSum).mul(l.quantity));
    }, new Decimal(0));

    const promoRes = await evaluatePromoCode({
      db: dbReaderAdapter,
      brandId: branch.brandId,
      promoCode: cmd.promoCode,
      grossSubtotal: grossFood,
      now: new Date(),
    });
    if (!promoRes.ok) return promoRes;

    const deliveryFee =
      cmd.orderSource === 'ONLINE_DELIVERY' ? new Decimal('2.99') : new Decimal(0);
    const snap = computeAuthoritativeLineSnapshots({
      lines: hydrated.value,
      promoDiscount: promoRes.value.promoDiscount,
      deliveryFee,
    });

    return ok({
      branchId: branch.id,
      currencyCode: branch.currencyCode,
      subtotal: formatMoney(snap.subtotal),
      vatTotal: formatMoney(snap.vatTotal),
      deliveryFee: formatMoney(snap.deliveryFee),
      promoDiscount: formatMoney(promoRes.value.promoDiscount),
      totalAmount: formatMoney(snap.totalAmount),
      allowLoyaltyEarn: promoRes.value.allowLoyaltyEarn,
      allowLoyaltyRedeem: promoRes.value.allowLoyaltyRedeem,
    });
  }
}
