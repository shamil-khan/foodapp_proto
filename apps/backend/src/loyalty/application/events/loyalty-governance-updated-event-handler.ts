import {
  LoyaltyProgramPolicyTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { LoyaltyGovernanceUpdatedPayload } from '@/loyalty/domain/loyalty-events';

// Idempotent read-model EventHandler projecting LoyaltyGovernanceUpdated onto LoyaltyProgramPolicyTable
export class LoyaltyGovernanceUpdatedEventHandler
  implements EventHandler<LoyaltyGovernanceUpdatedPayload>
{
  public static readonly CONSUMER_NAME = 'LoyaltyGovernanceUpdatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<LoyaltyGovernanceUpdatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = LoyaltyProgramPolicyTable.cols;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      LoyaltyGovernanceUpdatedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      // Claim consumer-scoped event ID inside active transaction so retries are 100% idempotent
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: LoyaltyGovernanceUpdatedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            prCols.eventId,
          ])
          .returning([
            prCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      const builder = sqlUpdate(LoyaltyProgramPolicyTable)
        .set({
          status: p.status,
          freezeExpiry: p.freezeExpiry,
          statusReason: p.statusReason,
        })
        .withAuditBump(event.metadata.actorId)
        .whereEq(pCols.issuerScope, p.issuerScope)
        .whereNull(pCols.deletedAt);

      if (p.issuerScope === 'MERCHANT' && p.brandId) {
        builder.whereEq(pCols.brandId, p.brandId);
      } else {
        builder.whereNull(pCols.brandId);
      }

      await tx.execute(builder.compile());
    });
  }
}
