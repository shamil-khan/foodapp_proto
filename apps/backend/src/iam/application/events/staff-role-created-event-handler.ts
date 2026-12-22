import {
  ProcessedEventTable,
  StaffRolePermissionTable,
  StaffRoleTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { StaffRoleCreatedPayload } from '@/iam/domain/iam-events';

// Idempotent read-model EventHandler projecting StaffRoleCreated onto StaffRole & StaffRolePermission
export class StaffRoleCreatedEventHandler implements EventHandler<StaffRoleCreatedPayload> {
  public static readonly CONSUMER_NAME = 'StaffRoleCreatedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(event: DomainEvent<StaffRoleCreatedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      StaffRoleCreatedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: StaffRoleCreatedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      await tx.execute(
        sqlInsert(StaffRoleTable)
          .values({
            id: p.roleId,
            brandId: p.brandId,
            name: p.name,
            description: p.description,
            isSystemRole: false,
            createdBy: event.metadata.actorId,
            updatedBy: event.metadata.actorId,
          })
          .compile(),
      );

      for (const perm of p.permissions) {
        await tx.execute(
          sqlInsert(StaffRolePermissionTable)
            .values({
              staffRoleId: p.roleId,
              permission: perm,
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );
      }
    });
  }
}
