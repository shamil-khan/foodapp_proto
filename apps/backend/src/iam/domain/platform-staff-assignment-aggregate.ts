import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { ok, type Result } from '@/core/domain/result';
import type { PlatformStaffRoleAssignedPayload } from '@/iam/domain/iam-events';

export interface PlatformStaffAssignmentState {
  userId: string;
  platformStaffRoleId: string | null;
}

// Event-sourced Aggregate Root recording internal platform staff role assignments in DomainEventStore
export class PlatformStaffAssignmentAggregate extends AggregateRoot<PlatformStaffAssignmentState> {
  private constructor(
    userId: string,
    state: PlatformStaffAssignmentState = {
      userId,
      platformStaffRoleId: null,
    },
  ) {
    super(userId, 'PlatformStaffAssignmentAggregate', state);
  }

  public static empty(userId: string): PlatformStaffAssignmentAggregate {
    return new PlatformStaffAssignmentAggregate(userId);
  }

  public assignRole(platformStaffRoleId: string, metadata: EventMetadata): Result<void> {
    this.raiseEvent<PlatformStaffRoleAssignedPayload>(
      'PlatformStaffRoleAssigned',
      {
        userId: this.id,
        platformStaffRoleId,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'PlatformStaffRoleAssigned') {
      const p = event.payload as PlatformStaffRoleAssignedPayload;
      this.state.userId = p.userId;
      this.state.platformStaffRoleId = p.platformStaffRoleId;
    }
  }

  public get snapshot(): Readonly<PlatformStaffAssignmentState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
