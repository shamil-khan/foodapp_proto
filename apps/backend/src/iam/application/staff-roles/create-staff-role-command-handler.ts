import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandPermission } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import { assertPermissionsEntitled } from '@/iam/domain/staff-access-policy';
import { StaffRoleAggregate, sanitizeBrandPermissions } from '@/iam/domain/staff-role-aggregate';

export interface CreateStaffRoleResult {
  readonly roleId: string;
  readonly name: string;
  readonly permissions: BrandPermission[];
}

export interface CreateStaffRoleCommand extends Command<CreateStaffRoleResult> {
  readonly brandId: string;
  readonly name: string;
  readonly description?: string;
  readonly permissions: readonly BrandPermission[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string;
}

// CommandHandler -> StaffRoleAggregate -> StaffRoleCreated -> DomainEventCommitter
export class CreateStaffRoleCommandHandler
  implements CommandHandler<CreateStaffRoleCommand, CreateStaffRoleResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly entitlements: BrandEntitlements;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    entitlements: BrandEntitlements,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.directory = directory;
    this.entitlements = entitlements;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateStaffRoleCommand): Promise<Result<CreateStaffRoleResult>> {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'staff:roles:manage');
    if (!access.ok) return access;

    const cleanName = cmd.name.trim().toUpperCase();
    const cleanPerms = sanitizeBrandPermissions(cmd.permissions);
    if (cleanPerms.length === 0) {
      return err(new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.'));
    }

    // Prevent creating custom roles containing rights outside the brand's subscription entitlements.
    // TODO(subscription-adr): Replace DefaultAllowAllEntitlementAdapter with subscription-backed directory.
    const entitlementSnapshot = await this.entitlements.getBrandEntitlements(cmd.brandId);
    const planCheck = assertPermissionsEntitled(
      cleanPerms,
      entitlementSnapshot.eligiblePermissions,
    );
    if (!planCheck.ok) return planCheck;

    // Prevent privilege escalation: caller cannot grant rights they do not hold
    const delegateCheck = this.authz.assertCanDelegate(cleanPerms);
    if (!delegateCheck.ok) return delegateCheck;

    if (await this.directory.isRoleNameTaken(cmd.brandId, cleanName)) {
      return err(
        new DomainError('ROLE_EXISTS', `Role "${cleanName}" already exists in this brand.`, 409),
      );
    }

    const riskPolicies = await this.directory.loadPermissionRiskPolicies();
    const roleId = crypto.randomUUID();
    const roleRes = StaffRoleAggregate.createCustom(
      roleId,
      {
        brandId: cmd.brandId,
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
        brandId: cmd.brandId,
      },
    );
    if (!roleRes.ok) return roleRes;

    // Commit StaffRoleCreated event & notify StaffRoleCreatedEventHandler
    await this.committer.commit(roleRes.value);
    return ok({
      roleId: roleRes.value.id,
      name: cleanName,
      permissions: cleanPerms,
    });
  }
}
