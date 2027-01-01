import type {
  BrandPaymentCardAddedPayload,
  BrandPaymentCardDeletedPayload,
  PrimaryBrandCardSetPayload,
} from '@/billing/domain/billing-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface BrandPaymentCardState {
  id: string;
  brandId: string;
  gatewayCode: string;
  cardBrand: string;
  last4: string;
  expiryMonth: number;
  expiryYear: number;
  holderName: string;
  billingPostcode: string | null;
  billingCountryCode: string;
  isPrimary: boolean;
  isDeleted: boolean;
}

const INITIAL_CARD_STATE: BrandPaymentCardState = {
  id: '',
  brandId: '',
  gatewayCode: 'STRIPE',
  cardBrand: 'VISA',
  last4: '0000',
  expiryMonth: 1,
  expiryYear: 2026,
  holderName: '',
  billingPostcode: null,
  billingCountryCode: 'GB',
  isPrimary: false,
  isDeleted: false,
};

// Event-sourced Aggregate Root governing tokenized B2B subscription payment cards
export class BrandPaymentCardAggregate extends AggregateRoot<BrandPaymentCardState> {
  private constructor(
    id: string,
    state: BrandPaymentCardState = structuredClone(INITIAL_CARD_STATE),
  ) {
    super(id, 'BrandPaymentCardAggregate', state);
  }

  public static empty(id: string): BrandPaymentCardAggregate {
    return new BrandPaymentCardAggregate(id);
  }

  public static fromSnapshot(id: string, state: BrandPaymentCardState): BrandPaymentCardAggregate {
    return new BrandPaymentCardAggregate(id, structuredClone(state));
  }

  public static addCard(
    cardId: string,
    params: {
      readonly brandId: string;
      readonly gatewayCode: string;
      readonly paymentMethodToken: string;
      readonly cardBrand: string;
      readonly last4: string;
      readonly expiryMonth: number;
      readonly expiryYear: number;
      readonly holderName: string;
      readonly billingPostcode?: string | null;
      readonly billingCountryCode: string;
      readonly isPrimary: boolean;
    },
    metadata: EventMetadata,
  ): Result<BrandPaymentCardAggregate> {
    if (params.paymentMethodToken.trim().length < 4 || params.holderName.trim().length < 2) {
      return err(
        new DomainError(
          'INVALID_PAYMENT_CARD',
          'Valid payment method token and cardholder name are required.',
          400,
        ),
      );
    }

    const agg = new BrandPaymentCardAggregate(cardId);
    agg.raiseEvent<BrandPaymentCardAddedPayload>(
      'BrandPaymentCardAdded',
      {
        cardId,
        brandId: params.brandId,
        gatewayCode: params.gatewayCode.trim().toUpperCase(),
        gatewayCustomerId: `cus_${params.brandId.slice(0, 8)}`,
        paymentMethodToken: params.paymentMethodToken.trim(),
        cardBrand: params.cardBrand.trim().toUpperCase(),
        last4: params.last4.trim(),
        expiryMonth: params.expiryMonth,
        expiryYear: params.expiryYear,
        holderName: params.holderName.trim(),
        billingPostcode: params.billingPostcode?.trim() || null,
        billingCountryCode: params.billingCountryCode.trim().toUpperCase(),
        isPrimary: params.isPrimary,
      },
      metadata,
    );
    return ok(agg);
  }

  public markPrimary(metadata: EventMetadata): Result<void> {
    if (this.state.isDeleted) {
      return err(new DomainError('CARD_NOT_FOUND', 'Saved payment card not found.', 404));
    }
    if (this.state.isPrimary) {
      return ok(undefined);
    }
    this.raiseEvent<PrimaryBrandCardSetPayload>(
      'PrimaryBrandCardSet',
      {
        cardId: this.id,
        brandId: this.state.brandId,
      },
      metadata,
    );
    return ok(undefined);
  }

  public removeCard(metadata: EventMetadata): Result<void> {
    if (this.state.isDeleted) {
      return ok(undefined);
    }
    this.raiseEvent<BrandPaymentCardDeletedPayload>(
      'BrandPaymentCardDeleted',
      {
        cardId: this.id,
        brandId: this.state.brandId,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    switch (event.eventType) {
      case 'BrandPaymentCardAdded': {
        const p = event.payload as BrandPaymentCardAddedPayload;
        this.state.id = p.cardId;
        this.state.brandId = p.brandId;
        this.state.gatewayCode = p.gatewayCode;
        this.state.cardBrand = p.cardBrand;
        this.state.last4 = p.last4;
        this.state.expiryMonth = p.expiryMonth;
        this.state.expiryYear = p.expiryYear;
        this.state.holderName = p.holderName;
        this.state.billingPostcode = p.billingPostcode;
        this.state.billingCountryCode = p.billingCountryCode;
        this.state.isPrimary = p.isPrimary;
        this.state.isDeleted = false;
        break;
      }
      case 'PrimaryBrandCardSet': {
        this.state.isPrimary = true;
        break;
      }
      case 'BrandPaymentCardDeleted': {
        this.state.isDeleted = true;
        this.state.isPrimary = false;
        break;
      }
    }
  }

  public get snapshot(): Readonly<BrandPaymentCardState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
