import * as crypto from 'node:crypto';
import { BrandPaymentCardAggregate } from '@/billing/domain/brand-payment-card-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface AddBrandPaymentCardCommand
  extends Command<{
    readonly cardId: string;
  }> {
  readonly brandId?: string;
  readonly gatewayCode?: string;
  readonly paymentMethodToken: string;
  readonly cardBrand: string;
  readonly last4: string;
  readonly expiryMonth: number;
  readonly expiryYear: number;
  readonly holderName: string;
  readonly billingPostcode?: string | null;
  readonly setAsPrimary?: boolean;
}

// Pure event-sourced CommandHandler emitting BrandPaymentCardAdded via DomainEventCommitter
export class AddBrandPaymentCardCommandHandler
  implements
    CommandHandler<
      AddBrandPaymentCardCommand,
      {
        readonly cardId: string;
      }
    >
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: AddBrandPaymentCardCommand): Promise<
    Result<{
      readonly cardId: string;
    }>
  > {
    const brandId = cmd.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'ledger:saved-card:manage');
    if (!access.ok) return access;

    const brand = await this.lookup.findBrandForSettlement(brandId);
    if (!brand) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }

    const existingCount = await this.lookup.countActivePaymentCards(brandId);
    const makePrimary = cmd.setAsPrimary ?? existingCount === 0;
    const cardId = crypto.randomUUID();

    const aggRes = BrandPaymentCardAggregate.addCard(
      cardId,
      {
        brandId,
        gatewayCode: cmd.gatewayCode ?? 'STRIPE',
        paymentMethodToken: cmd.paymentMethodToken,
        cardBrand: cmd.cardBrand,
        last4: cmd.last4,
        expiryMonth: cmd.expiryMonth,
        expiryYear: cmd.expiryYear,
        holderName: cmd.holderName,
        billingPostcode: cmd.billingPostcode,
        billingCountryCode: brand.countryCode,
        isPrimary: makePrimary,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);
    return ok({
      cardId,
    });
  }
}
