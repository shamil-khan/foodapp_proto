import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { validateStaffCode } from '@/iam/domain/device-pairing';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface SetStaffPinResult {
  readonly staffId: string;
  readonly staffCode: string;
}

export interface SetStaffPinCommand extends Command<SetStaffPinResult> {
  readonly staffId: string;
  readonly staffCode?: string;
  readonly pin: string;
}

// Rehydrate -> StaffMemberAggregate.configurePin -> StaffPinConfigured -> DomainEventCommitter
export class SetStaffPinCommandHandler
  implements CommandHandler<SetStaffPinCommand, SetStaffPinResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: IamLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: IamLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SetStaffPinCommand): Promise<Result<SetStaffPinResult>> {
    // Load v0 baseline for seeded/projected staff rows and replay PgEventStore events
    const baseline = await this.lookup.loadStaffMemberBaseline(cmd.staffId);
    const staff = await this.rehydrator.rehydrate(
      cmd.staffId,
      StaffMemberAggregate.empty,
      baseline,
    );
    if (!staff) {
      return err(new DomainError('STAFF_NOT_FOUND', 'Staff member not found.', 404));
    }

    const brandId = staff.snapshot.brandId;
    const isSelf = this.request.actorSource === 'POS_STAFF' && this.request.actorId === staff.id;
    if (!isSelf) {
      const access = this.authz.assertBrandAccess(brandId, 'staff:manage');
      if (!access.ok) return access;
    }

    if (cmd.staffCode !== undefined) {
      if (isSelf && !this.authz.hasPermission('staff:manage')) {
        return err(
          new DomainError(
            'FORBIDDEN',
            'Only staff managers can assign or change numeric staff codes.',
            403,
          ),
        );
      }
      const codeRes = validateStaffCode(cmd.staffCode);
      if (!codeRes.ok) return codeRes;
      if (await this.lookup.isStaffCodeTaken(brandId, codeRes.value, staff.id)) {
        return err(
          new DomainError(
            'STAFF_CODE_TAKEN',
            `Staff code "${codeRes.value}" is already assigned to another staff member.`,
            409,
          ),
        );
      }
    }

    const pinRes = staff.configurePin(
      {
        requestedCode: cmd.staffCode,
        pin: cmd.pin,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!pinRes.ok) return pinRes;

    // Commit StaffPinConfigured event & notify StaffPinConfiguredEventHandler
    await this.committer.commit(staff);
    return ok({
      staffId: staff.id,
      staffCode: staff.snapshot.staffCode ?? '',
    });
  }
}
