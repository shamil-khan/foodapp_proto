import * as crypto from 'node:crypto';
import type { RegionalLegalAgreementPublishedPayload } from '@/billing/domain/billing-events';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { LegalAgreementType } from '@/core/domain/shared-types';

export interface RegionalLegalAgreementState {
  id: string;
  countryCode: string;
  agreementType: LegalAgreementType;
  version: string;
  locale: string;
  title: string;
  contentSha256: string;
  feeChangeNoticeDays: number;
  deactivationNoticeDays: number;
  payoutHoldMaxDays: number;
  isActive: boolean;
}

const INITIAL_AGREEMENT_STATE: RegionalLegalAgreementState = {
  id: '',
  countryCode: 'GB',
  agreementType: 'MERCHANT_SERVICE_AGREEMENT',
  version: '2026.1',
  locale: 'en-GB',
  title: '',
  contentSha256: '',
  feeChangeNoticeDays: 30,
  deactivationNoticeDays: 14,
  payoutHoldMaxDays: 15,
  isActive: true,
};

// Event-sourced Aggregate Root governing versioned regional legal agreements & SHA-256 content hashes
export class RegionalLegalAgreementAggregate extends AggregateRoot<RegionalLegalAgreementState> {
  private constructor(
    id: string,
    state: RegionalLegalAgreementState = structuredClone(INITIAL_AGREEMENT_STATE),
  ) {
    super(id, 'RegionalLegalAgreementAggregate', state);
  }

  public static empty(id: string): RegionalLegalAgreementAggregate {
    return new RegionalLegalAgreementAggregate(id);
  }

  public static publish(
    agreementId: string,
    params: {
      readonly countryCode: string;
      readonly agreementType: LegalAgreementType;
      readonly version: string;
      readonly locale: string;
      readonly title: string;
      readonly summaryOfChanges?: string | null;
      readonly contentMarkdown: string;
      readonly governingLawJurisdiction: string;
      readonly disputeResolutionVenue: string;
      readonly feeChangeNoticeDays: number;
      readonly deactivationNoticeDays: number;
      readonly payoutHoldMaxDays: number;
      readonly requiresExplicitScrollToBottom?: boolean;
      readonly effectiveFrom?: string;
      readonly publishedByUserId: string;
    },
    metadata: EventMetadata,
  ): Result<RegionalLegalAgreementAggregate> {
    if (params.contentMarkdown.trim().length < 10) {
      return err(
        new DomainError(
          'INVALID_AGREEMENT_CONTENT',
          'Legal agreement contentMarkdown must be at least 10 characters.',
          400,
        ),
      );
    }
    if (params.feeChangeNoticeDays < 1 || params.deactivationNoticeDays < 1) {
      return err(
        new DomainError(
          'INVALID_NOTICE_PERIOD',
          'Statutory notice periods must be at least 1 day.',
          400,
        ),
      );
    }

    const contentSha256 = crypto
      .createHash('sha256')
      .update(params.contentMarkdown.trim())
      .digest('hex');

    const agg = new RegionalLegalAgreementAggregate(agreementId);
    agg.raiseEvent<RegionalLegalAgreementPublishedPayload>(
      'RegionalLegalAgreementPublished',
      {
        agreementId,
        countryCode: params.countryCode.trim().toUpperCase(),
        agreementType: params.agreementType,
        version: params.version.trim(),
        locale: params.locale.trim(),
        title: params.title.trim(),
        summaryOfChanges: params.summaryOfChanges?.trim() || null,
        contentMarkdown: params.contentMarkdown.trim(),
        contentSha256,
        governingLawJurisdiction: params.governingLawJurisdiction.trim(),
        disputeResolutionVenue: params.disputeResolutionVenue.trim(),
        feeChangeNoticeDays: params.feeChangeNoticeDays,
        deactivationNoticeDays: params.deactivationNoticeDays,
        payoutHoldMaxDays: Math.max(1, params.payoutHoldMaxDays),
        requiresExplicitScrollToBottom: Boolean(params.requiresExplicitScrollToBottom),
        effectiveFrom: params.effectiveFrom ?? new Date().toISOString(),
        publishedByUserId: params.publishedByUserId,
      },
      metadata,
    );
    return ok(agg);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'RegionalLegalAgreementPublished') {
      const p = event.payload as RegionalLegalAgreementPublishedPayload;
      this.state.id = p.agreementId;
      this.state.countryCode = p.countryCode;
      this.state.agreementType = p.agreementType;
      this.state.version = p.version;
      this.state.locale = p.locale;
      this.state.title = p.title;
      this.state.contentSha256 = p.contentSha256;
      this.state.feeChangeNoticeDays = p.feeChangeNoticeDays;
      this.state.deactivationNoticeDays = p.deactivationNoticeDays;
      this.state.payoutHoldMaxDays = p.payoutHoldMaxDays;
      this.state.isActive = true;
    }
  }

  public get snapshot(): Readonly<RegionalLegalAgreementState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
