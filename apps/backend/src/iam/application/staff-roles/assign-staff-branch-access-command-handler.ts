import type { PermissionEffect, TenantPermission } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface DirectPermissionRuleInput {
  readonly permission: TenantPermission;
  readonly effect?: PermissionEffect;
  readonly reason?: string;
  readonly validFrom?: string;
  readonly expiresAt?: string;
}

export interface AssignStaffBranchAccessCommand extends Command {
  readonly staffId: string;
  readonly branchId?: string;
  readonly roleId: string;
  readonly directPermissions?: readonly TenantPermission[];
  readonly directRules?: readonly DirectPermissionRuleInput[];
  readonly isPrimary?: boolean;
}

// Rehydrate -> StaffMemberAggregate.assignBranchAccess -> StaffBranchAccessAssigned -> DomainEventCommitter
export class AssignStaffBranchAccessCommandHandler
  implements CommandHandler<AssignStaffBranchAccessCommand>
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

  async execute(cmd: AssignStaffBranchAccessCommand): Promise<Result<void>> {
    // Load v0 baseline for seeded/projected staff rows and replay PgEventStore events
    const baseline = await this.lookup.loadStaffMemberBaseline(cmd.staffId);
    const staff = await this.rehydrator.rehydrate(
      cmd.staffId,
      StaffMemberAggregate.empty,
      baseline,
    );
    if (!staff) {
      return err(new DomainError('STAFF_NOT_FOUND', `Staff member ${cmd.staffId} not found.`, 404));
    }

    const brandId = staff.snapshot.brandId;
    const access = this.authz.assertBrandAccess(brandId, 'staff:manage');
    if (!access.ok) return access;

    const branchId = cmd.branchId && cmd.branchId.length > 0 ? cmd.branchId : this.request.branchId;
    if (!branchId) return err(new DomainError('MISSING_BRANCH', 'branchId is required.', 400));

    const membership = await this.lookup.validateBranchAndRoleInBrand(
      brandId,
      branchId,
      cmd.roleId,
    );
    if (!membership.branchExists) {
      return err(
        new DomainError(
          'BRANCH_FORBIDDEN',
          `Branch ${branchId} does not belong to brand ${brandId}.`,
          403,
        ),
      );
    }
    if (!membership.roleExists) {
      return err(
        new DomainError('ROLE_NOT_FOUND', 'Target role does not exist in this brand.', 404),
      );
    }

    const assignRes = staff.assignBranchAccess(
      {
        branchId,
        roleId: cmd.roleId,
        isPrimary: cmd.isPrimary,
        directPermissions: cmd.directPermissions,
        directRules: cmd.directRules,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!assignRes.ok) return assignRes;

    // Prevent privilege escalation across combined role rights + ALLOW direct permissions
    const combinedAllowed = Array.from(membership.rolePermissions).concat(
      Array.from(assignRes.value.allowDirectPermissions),
    );
    const delegateCheck = this.authz.assertCanDelegate(combinedAllowed);
    if (!delegateCheck.ok) return delegateCheck;

    // Commit StaffBranchAccessAssigned event & notify StaffBranchAccessAssignedEventHandler
    await this.committer.commit(staff);
    return ok(undefined);
  }
}
