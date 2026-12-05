import type { PlatformSupportScope } from '@foodapp/db';
import type { DomainError, Result } from '@/core/domain/result';
import type { SupportTicketGrant } from '@/support/domain/support-ticket';

export interface ValidateSupportTicketInput {
  readonly ticketId: string;
  readonly platformUserId: string;
  readonly requiredScope?: PlatformSupportScope;
  readonly expectedRestaurantId?: string;
  readonly expectedBranchId?: string;
  readonly httpMethod: string;
  readonly httpPath: string;
  readonly targetResourceId?: string;
}

/**
 * Inbound application port for validating brand-authorized JIT support tickets
 * (`X-Support-Ticket-Id`) and recording immutable `SupportAccessAuditLog` entries.
 */
export interface SupportAccessPort {
  validateAndAuditTicket(
    input: ValidateSupportTicketInput,
  ): Promise<Result<SupportTicketGrant, DomainError>>;
}
