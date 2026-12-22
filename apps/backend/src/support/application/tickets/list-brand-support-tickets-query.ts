import { type SupportTicketStatus, SupportTicketTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { SupportTicketRecord } from '@/support/domain/support-ticket';

export interface ListBrandSupportTicketsQuery extends Query<readonly SupportTicketRecord[]> {
  readonly brandId: string;
}

// Lists recent JIT support tickets for a brand directly via ReadRepository
export class ListBrandSupportTicketsQueryHandler
  implements QueryHandler<ListBrandSupportTicketsQuery, readonly SupportTicketRecord[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: ListBrandSupportTicketsQuery): Promise<readonly SupportTicketRecord[]> {
    const access = this.authz.assertBrandAccess(query.brandId, 'brand:support:authorize');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const tCols = SupportTicketTable.cols;
    const rows = await this.readRepo.findMany(
      sqlSelect(SupportTicketTable)
        .whereEq(tCols.brandId, query.brandId)
        .activeOnly()
        .orderBy(tCols.createdAt, 'DESC')
        .take(50)
        .compile(),
    );

    return rows.map((row) => ({
      id: row.id,
      brandId: row.brandId,
      branchId: row.branchId,
      requestedByStaffId: row.requestedByStaffId,
      approvedByStaffId: row.approvedByStaffId,
      approvedAt: row.approvedAt ? new Date(row.approvedAt) : null,
      assignedPlatformUserId: row.assignedPlatformUserId,
      scopePermission: row.scopePermission,
      reason: row.reason,
      attachmentUrl: row.attachmentUrl,
      attachmentNote: row.attachmentNote,
      status: row.status as SupportTicketStatus,
      expiresAt: new Date(row.expiresAt),
    }));
  }
}
