import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandPermission } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import { assertPermissionsEntitled } from '@/iam/domain/staff-access-policy';
import { StaffRoleAggregate, sanitizeBrandPermissions } from '@/iam/domain/staff-role-aggregate';

export interface UpdateStaffRoleCommand extends Command {
  readonly roleId: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly permissions: readonly BrandPermission[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string | null;
}

// Rehydrate -> StaffRoleAggregate.updateCustom -> StaffRoleUpdated -> DomainEventCommitter
export class UpdateStaffRoleCommandHandler implements CommandHandler<UpdateStaffRoleCommand> {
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

  async execute(cmd: UpdateStaffRoleCommand): Promise<Result<void>> {
    // Load v0 baseline for seeded/projected roles and replay PgEventStore events
    const baseline = await this.directory.loadStaffRoleBaseline(cmd.roleId);
    const aggregate = await this.rehydrator.rehydrate(
      cmd.roleId,
      StaffRoleAggregate.empty,
      baseline,
    );
    if (!aggregate || aggregate.snapshot.isDeleted) {
      return err(new DomainError('ROLE_NOT_FOUND', `Role ${cmd.roleId} not found.`, 404));
    }

    const access = this.authz.assertBrandAccess(aggregate.snapshot.brandId, 'staff:roles:manage');
    if (!access.ok) return access;

    const cleanPerms = sanitizeBrandPermissions(cmd.permissions);
    if (cleanPerms.length === 0) {
      return err(new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.'));
    }

    // TODO(subscription-adr): Replace DefaultAllowAllEntitlementAdapter with subscription-backed directory.
    const entitlementSnapshot = await this.entitlements.getBrandEntitlements(
      aggregate.snapshot.brandId,
    );
    const planCheck = assertPermissionsEntitled(
      cleanPerms,
      entitlementSnapshot.eligiblePermissions,
    );
    if (!planCheck.ok) return planCheck;

    const delegateCheck = this.authz.assertCanDelegate(cleanPerms);
    if (!delegateCheck.ok) return delegateCheck;

    if (cmd.name !== undefined) {
      const cleanName = cmd.name.trim().toUpperCase();
      if (cleanName !== aggregate.snapshot.name) {
        const dup = await this.directory.isRoleNameTaken(aggregate.snapshot.brandId, cleanName);
        if (dup) {
          return err(
            new DomainError(
              'ROLE_EXISTS',
              `Role "${cleanName}" already exists in this brand.`,
              409,
            ),
          );
        }
      }
    }

    const riskPolicies = await this.directory.loadPermissionRiskPolicies();
    const updateRes = aggregate.updateCustom(
      {
        name: cmd.name,
        description: cmd.description,
        permissions: cleanPerms,
        consentAcknowledged: cmd.consentAcknowledged,
        auditReason: cmd.auditReason,
        riskPolicies,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: aggregate.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    // Commit StaffRoleUpdated event & notify StaffRoleUpdatedEventHandler
    await this.committer.commit(aggregate);
    return ok(undefined);
  }
}
