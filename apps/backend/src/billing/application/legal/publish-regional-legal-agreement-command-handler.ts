import * as crypto from 'node:crypto';
import { RegionalLegalAgreementAggregate } from '@/billing/domain/regional-legal-agreement-aggregate';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import type { LegalAgreementType } from '@/core/domain/shared-types';

export interface PublishRegionalLegalAgreementCommand
  extends Command<{
    readonly agreementId: string;
    readonly contentSha256: string;
  }> {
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
}

// Pure event-sourced CommandHandler emitting RegionalLegalAgreementPublished via DomainEventCommitter
export class PublishRegionalLegalAgreementCommandHandler
  implements
    CommandHandler<
      PublishRegionalLegalAgreementCommand,
      {
        readonly agreementId: string;
        readonly contentSha256: string;
      }
    >
{
  private readonly committer: DomainEventCommitter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: PublishRegionalLegalAgreementCommand): Promise<
    Result<{
      readonly agreementId: string;
      readonly contentSha256: string;
    }>
  > {
    const perm = this.authz.assertPermission('platform:legal-agreement:create');
    if (!perm.ok) return perm;

    const agreementId = crypto.randomUUID();
    const aggRes = RegionalLegalAgreementAggregate.publish(
      agreementId,
      {
        countryCode: cmd.countryCode,
        agreementType: cmd.agreementType,
        version: cmd.version,
        locale: cmd.locale,
        title: cmd.title,
        summaryOfChanges: cmd.summaryOfChanges,
        contentMarkdown: cmd.contentMarkdown,
        governingLawJurisdiction: cmd.governingLawJurisdiction,
        disputeResolutionVenue: cmd.disputeResolutionVenue,
        feeChangeNoticeDays: cmd.feeChangeNoticeDays,
        deactivationNoticeDays: cmd.deactivationNoticeDays,
        payoutHoldMaxDays: cmd.payoutHoldMaxDays,
        requiresExplicitScrollToBottom: cmd.requiresExplicitScrollToBottom,
        publishedByUserId: this.request.actorId,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);
    const snap = aggRes.value.snapshot;
    return ok({
      agreementId: snap.id,
      contentSha256: snap.contentSha256,
    });
  }
}
