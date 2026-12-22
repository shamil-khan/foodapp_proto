import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { SupportTicketAggregate } from '@/support/domain/support-ticket-aggregate';

export interface CreateApprovedSupportTicketResultDto {
  readonly ticketId: string;
  readonly status: 'APPROVED';
  readonly expiresAt: string;
}

export interface CreateApprovedSupportTicketCommand
  extends Command<CreateApprovedSupportTicketResultDto> {
  readonly brandId: string;
  readonly branchId?: string | null;
  readonly assignedPlatformUserId?: string | null;
  readonly scopePermission: string;
  readonly reason: string;
  readonly attachmentUrl?: string | null;
  readonly attachmentNote?: string | null;
  readonly expiresInHours?: number;
}

// CommandHandler -> SupportTicketAggregate -> DomainEventCommitter (EventStore + Post-Commit EventBus)
export class CreateApprovedSupportTicketCommandHandler
  implements
    CommandHandler<CreateApprovedSupportTicketCommand, CreateApprovedSupportTicketResultDto>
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

  async execute(
    cmd: CreateApprovedSupportTicketCommand,
  ): Promise<Result<CreateApprovedSupportTicketResultDto>> {
    // Only authenticated brand staff (POS_STAFF) may authorize platform intervention on their tenant
    if (this.request.actorSource !== 'POS_STAFF') {
      return err(
        new DomainError(
          'FORBIDDEN',
          'Only authorized brand staff can create and approve support tickets.',
          403,
        ),
      );
    }

    // Verify caller belongs to target brand and holds brand:support:authorize right
    const access = this.authz.assertBrandAccess(cmd.brandId, 'brand:support:authorize');
    if (!access.ok) return access;

    // Instantiate event-sourced aggregate and validate domain invariants
    const ticketId = crypto.randomUUID();
    const aggRes = SupportTicketAggregate.createApproved(
      ticketId,
      {
        brandId: cmd.brandId,
        branchId: cmd.branchId,
        staffId: this.request.actorId,
        assignedPlatformUserId: cmd.assignedPlatformUserId,
        scopePermission: cmd.scopePermission,
        reason: cmd.reason,
        attachmentUrl: cmd.attachmentUrl,
        attachmentNote: cmd.attachmentNote,
        expiresInHours: cmd.expiresInHours,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    // Persist SupportTicketApproved event + Memento and publish post-commit
    await this.committer.commit(aggRes.value);

    return ok({
      ticketId: aggRes.value.id,
      status: 'APPROVED',
      expiresAt: aggRes.value.snapshot.expiresAt,
    });
  }
}
