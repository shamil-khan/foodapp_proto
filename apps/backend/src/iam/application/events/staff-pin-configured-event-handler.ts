import {
  BrandStaffTable,
  ProcessedEventTable,
  sqlInsert,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import type { RedisClientType } from '@/core/di/core-tokens';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { StaffPinConfiguredPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting StaffPinConfigured & clearing Redis PIN lockout attempts
export class StaffPinConfiguredEventHandler implements EventHandler<StaffPinConfiguredPayload> {
  public static readonly CONSUMER_NAME = 'StaffPinConfiguredEventHandler';
  private readonly uow: UnitOfWork;
  private readonly redis: RedisClientType;

  constructor(uow: UnitOfWork, redis: RedisClientType) {
    this.uow = uow;
    this.redis = redis;
  }

  async execute(event: DomainEvent<StaffPinConfiguredPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const sCols = BrandStaffTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      StaffPinConfiguredEventHandler.CONSUMER_NAME,
    );

    const committed = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffPinConfiguredEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return false;

      await tx.execute(
        sqlUpdate(BrandStaffTable)
          .set({
            staffCode: p.staffCode,
            pinHash: p.pinHash,
          })
          .withAuditBump(event.metadata.actorId)
          .whereEq(sCols.id, p.staffId)
          .whereNull(sCols.deletedAt)
          .compile(),
      );
      return true;
    });

    if (committed) {
      if (!this.redis.isOpen) await this.redis.connect();
      await this.redis.del(`pos:pin:attempts:${p.brandId}:${p.staffCode}`);
    }
  }
}
