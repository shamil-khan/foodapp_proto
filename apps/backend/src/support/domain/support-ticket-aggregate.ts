import {
  PLATFORM_SUPPORT_SCOPES,
  type PlatformSupportScope,
  type SupportTicketStatus,
} from '@foodapp/db';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

const VALID_SUPPORT_SCOPES = new Set<string>(PLATFORM_SUPPORT_SCOPES);

export interface SupportTicketApprovedPayload {
  readonly ticketId: string;
  readonly brandId: string;
  readonly branchId: string | null;
  readonly requestedByStaffId: string;
  readonly approvedByStaffId: string;
  readonly approvedAt: string;
  readonly assignedPlatformUserId: string | null;
  readonly scopePermission: PlatformSupportScope;
  readonly reason: string;
  readonly attachmentUrl: string | null;
  readonly attachmentNote: string | null;
  readonly expiresAt: string;
}

export interface SupportTicketRevokedPayload {
  readonly ticketId: string;
  readonly brandId: string;
  readonly revokedByStaffId: string;
  readonly revokedAt: string;
}

export interface SupportTicketState {
  brandId: string;
  branchId: string | null;
  requestedByStaffId: string;
  approvedByStaffId: string | null;
  approvedAt: string | null;
  assignedPlatformUserId: string | null;
  scopePermission: string;
  reason: string;
  attachmentUrl: string | null;
  attachmentNote: string | null;
  status: SupportTicketStatus;
  expiresAt: string;
  revokedByStaffId: string | null;
  revokedAt: string | null;
}

const INITIAL_TICKET_STATE: SupportTicketState = {
  brandId: '',
  branchId: null,
  requestedByStaffId: '',
  approvedByStaffId: null,
  approvedAt: null,
  assignedPlatformUserId: null,
  scopePermission: '',
  reason: '',
  attachmentUrl: null,
  attachmentNote: null,
  status: 'PENDING_APPROVAL',
  expiresAt: new Date(0).toISOString(),
  revokedByStaffId: null,
  revokedAt: null,
};

/**
 * Event-sourced Aggregate Root governing Just-In-Time (JIT) platform support tickets.
 * Enforces valid support scope permissions, clamps expiration TTL between 1 and 24 hours,
 * and records immutable approval/revocation domain events for auditability.
 */
export class SupportTicketAggregate extends AggregateRoot<SupportTicketState> {
  private constructor(
    id: string,
    state: SupportTicketState = structuredClone(INITIAL_TICKET_STATE),
  ) {
    super(id, 'SupportTicketAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): SupportTicketAggregate {
    return new SupportTicketAggregate(id);
  }

  // Factory method: validates scope, clamps TTL (1–24h), and raises SupportTicketApproved
  public static createApproved(
    id: string,
    params: {
      readonly brandId: string;
      readonly branchId?: string | null;
      readonly staffId: string;
      readonly assignedPlatformUserId?: string | null;
      readonly scopePermission: string;
      readonly reason: string;
      readonly attachmentUrl?: string | null;
      readonly attachmentNote?: string | null;
      readonly expiresInHours?: number;
      readonly now?: Date;
    },
    metadata: EventMetadata,
  ): Result<SupportTicketAggregate> {
    if (!VALID_SUPPORT_SCOPES.has(params.scopePermission)) {
      return err(new DomainError('INVALID_SUPPORT_SCOPE', 'Invalid support scope requested.', 400));
    }

    // Clamp JIT support grant duration between 1 and 24 hours
    const hours = Math.min(Math.max(params.expiresInHours ?? 4, 1), 24);
    const now = params.now ?? new Date();
    const expiresAt = new Date(now.getTime() + hours * 3_600_000);

    const agg = new SupportTicketAggregate(id);
    agg.raiseEvent<SupportTicketApprovedPayload>(
      'SupportTicketApproved',
      {
        ticketId: id,
        brandId: params.brandId,
        branchId: params.branchId ?? null,
        requestedByStaffId: params.staffId,
        approvedByStaffId: params.staffId,
        approvedAt: now.toISOString(),
        assignedPlatformUserId: params.assignedPlatformUserId ?? null,
        scopePermission: params.scopePermission as PlatformSupportScope,
        reason: params.reason.trim(),
        attachmentUrl: params.attachmentUrl?.trim() ?? null,
        attachmentNote: params.attachmentNote?.trim() ?? null,
        expiresAt: expiresAt.toISOString(),
      },
      {
        ...metadata,
        brandId: params.brandId,
      },
    );

    return ok(agg);
  }

  // Immediately revokes an active ticket (idempotent no-op if already REVOKED)
  public revoke(staffId: string, metadata: EventMetadata, now: Date = new Date()): Result<void> {
    if (this.state.status === 'REVOKED') {
      return ok(undefined);
    }

    this.raiseEvent<SupportTicketRevokedPayload>(
      'SupportTicketRevoked',
      {
        ticketId: this.id,
        brandId: this.state.brandId,
        revokedByStaffId: staffId,
        revokedAt: now.toISOString(),
      },
      {
        ...metadata,
        brandId: this.state.brandId,
      },
    );

    return ok(undefined);
  }

  // Captures a memento snapshot every 5 aggregate versions to bound event replay length
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  // Deterministic event-sourcing state reducer invoked on new events and stream replay
  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'SupportTicketApproved') {
      const p = event.payload as SupportTicketApprovedPayload;
      this.state.brandId = p.brandId;
      this.state.branchId = p.branchId;
      this.state.requestedByStaffId = p.requestedByStaffId;
      this.state.approvedByStaffId = p.approvedByStaffId;
      this.state.approvedAt = p.approvedAt;
      this.state.assignedPlatformUserId = p.assignedPlatformUserId;
      this.state.scopePermission = p.scopePermission;
      this.state.reason = p.reason;
      this.state.attachmentUrl = p.attachmentUrl;
      this.state.attachmentNote = p.attachmentNote;
      this.state.status = 'APPROVED';
      this.state.expiresAt = p.expiresAt;
    } else if (event.eventType === 'SupportTicketRevoked') {
      const p = event.payload as SupportTicketRevokedPayload;
      this.state.status = 'REVOKED';
      this.state.revokedByStaffId = p.revokedByStaffId;
      this.state.revokedAt = p.revokedAt;
    }
  }

  public get snapshot(): Readonly<SupportTicketState> {
    return this.state;
  }
}
