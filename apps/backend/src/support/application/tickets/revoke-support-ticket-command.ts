import { SupportTicketTable, sqlSelect } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import {
  SupportTicketAggregate,
  type SupportTicketState,
} from '@/support/domain/support-ticket-aggregate';

export interface RevokeSupportTicketCommand extends Command {
  readonly ticketId: string;
}

// Rehydrate -> Raise SupportTicketRevoked -> DomainEventCommitter.commit
export class RevokeSupportTicketCommandHandler
  implements CommandHandler<RevokeSupportTicketCommand>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    readRepo: ReadRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  // Loads v0 baseline snapshot from SupportTicketTable only if ticket was seeded without prior events
  private async loadBaselineState(ticketId: string): Promise<SupportTicketState | undefined> {
    const tCols = SupportTicketTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(SupportTicketTable).whereEq(tCols.id, ticketId).activeOnly().compile(),
    );
    if (!row) return undefined;

    return {
      brandId: row.brandId,
      branchId: row.branchId,
      requestedByStaffId: row.requestedByStaffId,
      approvedByStaffId: row.approvedByStaffId,
      approvedAt: row.approvedAt ? new Date(row.approvedAt).toISOString() : null,
      assignedPlatformUserId: row.assignedPlatformUserId,
      scopePermission: row.scopePermission,
      reason: row.reason,
      attachmentUrl: row.attachmentUrl,
      attachmentNote: row.attachmentNote,
      status: row.status as SupportTicketState['status'],
      expiresAt: new Date(row.expiresAt).toISOString(),
      revokedByStaffId: row.revokedByStaffId,
      revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
    };
  }

  async execute(cmd: RevokeSupportTicketCommand): Promise<Result<void>> {
    const baseline = await this.loadBaselineState(cmd.ticketId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.ticketId,
      SupportTicketAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(new DomainError('TICKET_NOT_FOUND', 'Support ticket not found.', 404));
    }

    // Confirm caller holds brand:support:authorize for the ticket's brand
    const access = this.authz.assertBrandAccess(
      aggregate.snapshot.brandId,
      'brand:support:authorize',
    );
    if (!access.ok) return access;

    // Execute domain transition and raise SupportTicketRevoked
    const revokeRes = aggregate.revoke(this.request.actorId, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!revokeRes.ok) return revokeRes;

    // Commit raised event + optional Memento and publish post-commit
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
