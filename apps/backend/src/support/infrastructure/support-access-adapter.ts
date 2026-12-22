import {
  SupportTicketAuditLogTable,
  type SupportTicketStatus,
  SupportTicketTable,
  sqlInsert,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import { DomainError, err, type Result } from '@/core/domain/result';
import type {
  SupportAccessPort,
  ValidateSupportTicketInput,
} from '@/support/application/support-access-port';
import {
  evaluateSupportTicketAccess,
  type SupportTicketGrant,
  type SupportTicketRecord,
} from '@/support/domain/support-ticket';

// Narrow hexagonal adapter validating X-Support-Ticket-Id during platform elevation and writing audit logs
export class SupportAccessAdapter implements SupportAccessPort {
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  private async findTicketById(ticketId: string): Promise<SupportTicketRecord | null> {
    const tCols = SupportTicketTable.cols;
    const row = await this.uow.queryOne(
      sqlSelect(SupportTicketTable).whereEq(tCols.id, ticketId).activeOnly().compile(),
    );
    if (!row) return null;

    return {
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
    };
  }

  async validateAndAuditTicket(
    input: ValidateSupportTicketInput,
  ): Promise<Result<SupportTicketGrant, DomainError>> {
    const ticket = await this.findTicketById(input.ticketId);
    if (!ticket) {
      return err(
        new DomainError(
          'SUPPORT_TICKET_NOT_FOUND',
          `Support ticket ${input.ticketId} was not found.`,
          404,
        ),
      );
    }

    const decision = evaluateSupportTicketAccess({
      ticket,
      platformUserId: input.platformUserId,
      requiredScope: input.requiredScope,
      expectedBrandId: input.expectedBrandId,
      expectedBranchId: input.expectedBranchId,
    });
    if (!decision.ok) {
      return decision;
    }

    // Persist tamper-evident audit entry recording method, path, and target resource ID
    const auditIns = sqlInsert(SupportTicketAuditLogTable)
      .values({
        ticketId: ticket.id,
        brandId: ticket.brandId,
        branchId: ticket.branchId,
        platformUserId: input.platformUserId,
        scopePermission: ticket.scopePermission,
        httpMethod: input.httpMethod,
        httpPath: input.httpPath,
        targetResourceId: input.targetResourceId ?? null,
      })
      .compile();
    await this.uow.execute(auditIns);

    return decision;
  }
}
