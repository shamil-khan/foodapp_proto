import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';

export interface SuspendPosStaffCommand extends Command {
  readonly staffId: string;
  readonly suspensionReason: string;
}

// Suspends an active BrandStaff account within a brand (rank & self-action rules enforced by StaffMemberAggregate)
export class SuspendPosStaffCommandHandler implements CommandHandler<SuspendPosStaffCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SuspendPosStaffCommand): Promise<Result<void>> {
    const baseline = await this.directory.loadStaffMemberBaseline(cmd.staffId);
    const staff = await this.rehydrator.rehydrate(
      cmd.staffId,
      StaffMemberAggregate.empty,
      baseline,
    );
    if (!staff) {
      return err(new DomainError('STAFF_NOT_FOUND', `Staff member ${cmd.staffId} not found.`, 404));
    }

    const brandId = staff.snapshot.brandId;
    const isPlatformAdmin = this.authz.isPlatformAdmin();

    if (!isPlatformAdmin) {
      const access = this.authz.assertBrandAccess(brandId, 'staff:member:suspend');
      if (!access.ok) return access;
    }

    const targetRoleName = await this.directory.findStaffPrimaryRoleName(staff.id, true);
    const suspendRes = staff.suspend(
      {
        suspendedByActorId: this.request.actorId,
        suspensionReason: cmd.suspensionReason,
        isSelf: this.request.actorSource === 'POS_STAFF' && this.request.actorId === staff.id,
        isPlatformAdmin,
        actorHasBrandOwnership: this.authz.hasPermission('brand:ownership:hold'),
        targetRoleName,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!suspendRes.ok) return suspendRes;

    await this.committer.commit(staff);
    return ok(undefined);
  }
}
