import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { validateStaffCode } from '@/iam/domain/device-pairing';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface CreatePosStaffResult {
  readonly staffId: string;
  readonly username: string;
  readonly staffCode: string | null;
}

export interface CreatePosStaffCommand extends Command<CreatePosStaffResult> {
  readonly brandId: string;
  readonly name: string;
  readonly username: string;
  readonly password: string;
  readonly staffCode?: string;
  readonly pin?: string;
  readonly branchId: string;
  readonly roleId: string;
}

// CommandHandler -> StaffMemberAggregate -> PosStaffProvisioned -> DomainEventCommitter
export class CreatePosStaffCommandHandler
  implements CommandHandler<CreatePosStaffCommand, CreatePosStaffResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: IamLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: IamLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreatePosStaffCommand): Promise<Result<CreatePosStaffResult>> {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'staff:manage');
    if (!access.ok) return access;

    const cleanUsername = cmd.username.trim().toLowerCase();
    if (await this.lookup.isUsernameTaken(cmd.brandId, cleanUsername)) {
      return err(
        new DomainError('USERNAME_TAKEN', `Username "${cleanUsername}" is already taken.`, 409),
      );
    }

    if (cmd.staffCode !== undefined) {
      const codeRes = validateStaffCode(cmd.staffCode);
      if (!codeRes.ok) return codeRes;
      if (await this.lookup.isStaffCodeTaken(cmd.brandId, codeRes.value)) {
        return err(
          new DomainError(
            'STAFF_CODE_TAKEN',
            `Staff code "${codeRes.value}" is already assigned to another staff member.`,
            409,
          ),
        );
      }
    }

    const membership = await this.lookup.validateBranchAndRoleInBrand(
      cmd.brandId,
      cmd.branchId,
      cmd.roleId,
    );
    if (!membership.branchExists) {
      return err(
        new DomainError('BRANCH_FORBIDDEN', 'Target branch does not belong to brand.', 403),
      );
    }
    if (!membership.roleExists) {
      return err(new DomainError('ROLE_NOT_FOUND', 'Role not found in this brand.', 404));
    }

    const delegateCheck = this.authz.assertCanDelegate(membership.rolePermissions);
    if (!delegateCheck.ok) return delegateCheck;

    const staffId = crypto.randomUUID();
    const staffRes = StaffMemberAggregate.provision(
      staffId,
      {
        brandId: cmd.brandId,
        name: cmd.name,
        username: cmd.username,
        password: cmd.password,
        staffCode: cmd.staffCode,
        pin: cmd.pin,
        branchId: cmd.branchId,
        roleId: cmd.roleId,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!staffRes.ok) return staffRes;

    // Commit PosStaffProvisioned event & notify PosStaffProvisionedEventHandler
    await this.committer.commit(staffRes.value);
    const snap = staffRes.value.snapshot;
    return ok({
      staffId: snap.id,
      username: snap.username ?? cleanUsername,
      staffCode: snap.staffCode,
    });
  }
}
