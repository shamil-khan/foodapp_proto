import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandPermission, PermissionEffect } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import { assertPermissionsEntitled } from '@/iam/domain/staff-access-policy';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';

export interface DirectPermissionRuleInput {
  readonly permission: BrandPermission;
  readonly effect?: PermissionEffect;
  readonly reason?: string;
  readonly validFrom?: string;
  readonly expiresAt?: string;
}

export interface AssignStaffBranchAccessCommand extends Command {
  readonly staffId: string;
  readonly branchId?: string;
  readonly roleId: string;
  readonly directPermissions?: readonly BrandPermission[];
  readonly directRules?: readonly DirectPermissionRuleInput[];
  readonly isPrimary?: boolean;
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string;
}

// Rehydrate -> StaffMemberAggregate.assignBranchAccess -> StaffBranchAccessAssigned -> DomainEventCommitter
export class AssignStaffBranchAccessCommandHandler
  implements CommandHandler<AssignStaffBranchAccessCommand>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly entitlements: BrandEntitlements;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    entitlements: BrandEntitlements,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.entitlements = entitlements;
    this.authz = authz;
    this.request = request;
  }

  private async validateTargetAssignment(
    staffId: string,
    brandId: string,
    branchId: string,
    roleId: string,
  ) {
    const [membership, currentRoleName] = await Promise.all([
      this.directory.validateBranchAndRoleInBrand(brandId, branchId, roleId),
      this.directory.findStaffPrimaryRoleName(staffId),
    ]);
    if (!membership.branchExists)
      return err(
        new DomainError(
          'BRANCH_FORBIDDEN',
          `Branch ${branchId} does not belong to brand ${brandId}.`,
          403,
        ),
      );
    if (!membership.roleExists)
      return err(
        new DomainError('ROLE_NOT_FOUND', 'Target role does not exist in this brand.', 404),
      );
    return ok({
      rolePermissions: membership.rolePermissions,
      currentRoleName,
      targetRoleName: membership.roleName,
    });
  }

  async execute(cmd: AssignStaffBranchAccessCommand): Promise<Result<void>> {
    // Load v0 baseline for seeded/projected staff rows and replay PgEventStore events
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
    const access = this.authz.assertBrandAccess(brandId, 'staff:member:update');
    if (!access.ok) return access;

    // Industry-standard Separation of Duties: block self-role & self-permission modification
    if (this.request.actorSource === 'POS_STAFF' && this.request.actorId === staff.id) {
      return err(
        new DomainError(
          'SELF_ACCESS_MODIFICATION_FORBIDDEN',
          'You cannot modify your own role or permissions. Ask another manager or the brand owner.',
          403,
        ),
      );
    }

    const branchId = cmd.branchId && cmd.branchId.length > 0 ? cmd.branchId : this.request.branchId;
    if (!branchId) return err(new DomainError('MISSING_BRANCH', 'branchId is required.', 400));

    const targetRes = await this.validateTargetAssignment(staff.id, brandId, branchId, cmd.roleId);
    if (!targetRes.ok) return targetRes;

    const riskPolicies = await this.directory.loadPermissionRiskPolicies();
    const assignRes = staff.assignBranchAccess(
      {
        branchId,
        roleId: cmd.roleId,
        currentRoleName: targetRes.value.currentRoleName,
        targetRoleName: targetRes.value.targetRoleName,
        actorHasBrandOwnership: this.authz.hasPermission('brand:ownership:hold'),
        isPrimary: cmd.isPrimary,
        directPermissions: cmd.directPermissions,
        directRules: cmd.directRules,
        consentAcknowledged: cmd.consentAcknowledged,
        auditReason: cmd.auditReason,
        riskPolicies,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );

    if (!assignRes.ok) return assignRes;

    // Prevent privilege escalation across combined role rights + ALLOW direct permissions
    const combinedAllowed = Array.from(targetRes.value.rolePermissions).concat(
      Array.from(assignRes.value.allowDirectPermissions),
    );
    // TODO(subscription-adr): Enforces active plan eligibility once real entitlements replace DefaultAllowAllEntitlementAdapter.
    const entitlementSnapshot = await this.entitlements.getBrandEntitlements(brandId);
    const planCheck = assertPermissionsEntitled(
      combinedAllowed,
      entitlementSnapshot.eligiblePermissions,
    );
    if (!planCheck.ok) return planCheck;

    const delegateCheck = this.authz.assertCanDelegate(combinedAllowed);
    if (!delegateCheck.ok) return delegateCheck;

    // Commit StaffBranchAccessAssigned event & notify StaffBranchAccessAssignedEventHandler
    await this.committer.commit(staff);
    return ok(undefined);
  }
}
