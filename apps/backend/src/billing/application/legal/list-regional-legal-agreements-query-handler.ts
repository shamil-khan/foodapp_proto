import { RegionalLegalAgreementTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface AdminLegalAgreementItemDto {
  readonly id: string;
  readonly countryCode: string;
  readonly agreementType: string;
  readonly version: string;
  readonly locale: string;
  readonly title: string;
  readonly summaryOfChanges: string | null;
  readonly contentMarkdown: string;
  readonly contentSha256: string;
  readonly governingLawJurisdiction: string;
  readonly disputeResolutionVenue: string;
  readonly feeChangeNoticeDays: number;
  readonly deactivationNoticeDays: number;
  readonly payoutHoldMaxDays: number;
  readonly requiresExplicitScrollToBottom: boolean;
  readonly effectiveFrom: string;
  readonly isActive: boolean;
}

export interface ListRegionalLegalAgreementsQuery
  extends Query<readonly AdminLegalAgreementItemDto[]> {
  readonly countryCode?: string;
}

// Lists active and historical regional legal agreement versions for Platform Admin
export class ListRegionalLegalAgreementsQueryHandler
  implements QueryHandler<ListRegionalLegalAgreementsQuery, readonly AdminLegalAgreementItemDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(
    query: ListRegionalLegalAgreementsQuery,
  ): Promise<readonly AdminLegalAgreementItemDto[]> {
    const perm = this.authz.assertPermission('platform:legal-agreement:read');
    if (!perm.ok) throw new DomainError(perm.error.code, perm.error.message, 403);

    const lCols = RegionalLegalAgreementTable.cols;
    const builder = sqlSelect(RegionalLegalAgreementTable)
      .activeOnly()
      .orderBy(lCols.countryCode, 'ASC')
      .orderBy(lCols.effectiveFrom, 'DESC');
    if (query.countryCode?.trim()) {
      builder.whereEq(lCols.countryCode, query.countryCode.trim().toUpperCase());
    }

    const rows = await this.readRepo.findMany(builder.compile());
    return rows.map((r) => ({
      id: r.id,
      countryCode: r.countryCode,
      agreementType: r.agreementType,
      version: r.version,
      locale: r.locale,
      title: r.title,
      summaryOfChanges: r.summaryOfChanges,
      contentMarkdown: r.contentMarkdown,
      contentSha256: r.contentSha256,
      governingLawJurisdiction: r.governingLawJurisdiction,
      disputeResolutionVenue: r.disputeResolutionVenue,
      feeChangeNoticeDays: r.feeChangeNoticeDays,
      deactivationNoticeDays: r.deactivationNoticeDays,
      payoutHoldMaxDays: r.payoutHoldMaxDays,
      requiresExplicitScrollToBottom: r.requiresExplicitScrollToBottom,
      effectiveFrom: new Date(r.effectiveFrom).toISOString(),
      isActive: r.isActive,
    }));
  }
}

export type { AdminLegalAgreementItemDto as RegionalLegalAgreementAdminDto };
