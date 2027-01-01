import { BillingComplianceAuditLogTable, BrandRiskHoldTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandRiskHoldSummaryDto {
  readonly id: string;
  readonly brandId: string;
  readonly caseReference: string;
  readonly caseCategory: string;
  readonly severity: string;
  readonly holdScope: string;
  readonly status: string;
  readonly title: string;
  readonly merchantVisibleReason: string;
  readonly internalInvestigationNotes: string | null;
  readonly heldAmountAtStart: string;
  readonly currencyCode: string;
  readonly holdStartedAt: string;
  readonly holdExpiresAt: string;
  readonly resolvedAt: string | null;
  readonly resolutionOutcome: string | null;
}

export interface BillingComplianceLogSummaryDto {
  readonly id: string;
  readonly brandId: string;
  readonly subscriptionId: string | null;
  readonly riskHoldId: string | null;
  readonly eventType: string;
  readonly agreementVersion: string | null;
  readonly noticeDaysApplied: number | null;
  readonly noticeEffectiveAt: string | null;
  readonly actorId: string;
  readonly actorSource: string;
  readonly reason: string;
  readonly createdAt: string;
}

export interface ListBrandRiskHoldsQuery extends Query<readonly BrandRiskHoldSummaryDto[]> {
  readonly brandId?: string;
}

export interface ListBillingComplianceLogsQuery
  extends Query<readonly BillingComplianceLogSummaryDto[]> {
  readonly brandId?: string;
}

// Lists brand risk holds for Platform Admin risk & compliance management
export class ListBrandRiskHoldsQueryHandler
  implements QueryHandler<ListBrandRiskHoldsQuery, readonly BrandRiskHoldSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListBrandRiskHoldsQuery): Promise<readonly BrandRiskHoldSummaryDto[]> {
    const perm = this.authz.assertPermission('platform:risk-hold:read');
    if (!perm.ok) throw new DomainError(perm.error.code, perm.error.message, 403);

    const hCols = BrandRiskHoldTable.cols;
    const builder = sqlSelect(BrandRiskHoldTable)
      .activeOnly()
      .orderBy(hCols.holdStartedAt, 'DESC')
      .take(100);
    if (query.brandId) {
      builder.whereEq(hCols.brandId, query.brandId);
    }

    const rows = await this.readRepo.findMany(builder.compile());
    return rows.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      caseReference: r.caseReference,
      caseCategory: r.caseCategory,
      severity: r.severity,
      holdScope: r.holdScope,
      status: r.status,
      title: r.title,
      merchantVisibleReason: r.merchantVisibleReason,
      internalInvestigationNotes: r.internalInvestigationNotes,
      heldAmountAtStart: r.heldAmountAtStart,
      currencyCode: r.currencyCode,
      holdStartedAt: new Date(r.holdStartedAt).toISOString(),
      holdExpiresAt: new Date(r.holdExpiresAt).toISOString(),
      resolvedAt: r.resolvedAt ? new Date(r.resolvedAt).toISOString() : null,
      resolutionOutcome: r.resolutionOutcome,
    }));
  }
}

// Lists immutable billing compliance audit logs for Platform Admin oversight
export class ListBillingComplianceLogsQueryHandler
  implements QueryHandler<ListBillingComplianceLogsQuery, readonly BillingComplianceLogSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(
    query: ListBillingComplianceLogsQuery,
  ): Promise<readonly BillingComplianceLogSummaryDto[]> {
    const perm = this.authz.assertPermission('platform:compliance-log:read');
    if (!perm.ok) throw new DomainError(perm.error.code, perm.error.message, 403);

    const lCols = BillingComplianceAuditLogTable.cols;
    const builder = sqlSelect(BillingComplianceAuditLogTable)
      .orderBy(lCols.createdAt, 'DESC')
      .take(100);
    if (query.brandId) {
      builder.whereEq(lCols.brandId, query.brandId);
    }

    const rows = await this.readRepo.findMany(builder.compile());
    return rows.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      subscriptionId: r.subscriptionId,
      riskHoldId: r.riskHoldId,
      eventType: r.eventType,
      agreementVersion: r.agreementVersion,
      noticeDaysApplied: r.noticeDaysApplied,
      noticeEffectiveAt: r.noticeEffectiveAt ? new Date(r.noticeEffectiveAt).toISOString() : null,
      actorId: r.actorId,
      actorSource: r.actorSource,
      reason: r.reason,
      createdAt: new Date(r.createdAt).toISOString(),
    }));
  }
}
