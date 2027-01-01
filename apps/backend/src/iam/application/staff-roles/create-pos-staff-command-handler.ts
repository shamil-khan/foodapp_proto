import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { StaffIdProofInput } from '@/iam/domain/iam-events';
import {
  assertBrandOwnerRolePolicy,
  assertPermissionsEntitled,
} from '@/iam/domain/staff-access-policy';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import { validateNumericPin, validateStaffCode } from '@/iam/domain/terminal-pairing';

export interface CreatePosStaffCommand extends Command<CreatePosStaffResult> {
  readonly brandId: string;
  readonly fullName: string;
  readonly preferredName?: string | null;
  readonly username: string;
  readonly email?: string | null;
  readonly primaryPhone?: string | null;
  readonly secondaryPhone?: string | null;
  readonly whatsappNumber?: string | null;
  readonly password: string;
  readonly staffCode?: string;
  readonly pin?: string;
  readonly branchId: string;
  readonly roleId: string;
  readonly primaryAddress?: string | null;
  readonly secondaryAddress?: string | null;
  readonly avatarUrl?: string | null;
  readonly idProofs?: readonly (StaffIdProofInput | undefined)[];
  readonly designation?: string | null;
}

export interface CreatePosStaffResult {
  readonly staffId: string;
  readonly username: string;
  readonly staffCode: string | null;
}

// Provisions a new BrandStaff member with profile, contacts, immutable ID proofs, and branch role
export class CreatePosStaffCommandHandler
  implements CommandHandler<CreatePosStaffCommand, CreatePosStaffResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly entitlements: BrandEntitlements;
  private readonly crypto: CredentialCrypto;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    entitlements: BrandEntitlements,
    cryptoService: CredentialCrypto,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.directory = directory;
    this.entitlements = entitlements;
    this.crypto = cryptoService;
    this.authz = authz;
    this.request = request;
  }

  private async validateOptionalStaffCode(
    brandId: string,
    rawCode?: string,
  ): Promise<Result<void>> {
    if (rawCode === undefined || rawCode.trim().length === 0) {
      return ok(undefined);
    }
    const codeRes = validateStaffCode(rawCode);
    if (!codeRes.ok) return codeRes;
    if (await this.directory.isStaffCodeTaken(brandId, codeRes.value)) {
      return err(
        new DomainError(
          'STAFF_CODE_TAKEN',
          `Staff code "${codeRes.value}" is already assigned to another staff member.`,
          409,
        ),
      );
    }
    return ok(undefined);
  }

  async execute(cmd: CreatePosStaffCommand): Promise<Result<CreatePosStaffResult>> {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'staff:member:create');
    if (!access.ok) return access;

    const cleanUsername = cmd.username.trim().toLowerCase();
    const [usernameTaken, target] = await Promise.all([
      this.directory.isUsernameTaken(cmd.brandId, cleanUsername),
      this.directory.validateBranchAndRoleInBrand(cmd.brandId, cmd.branchId, cmd.roleId),
    ]);

    if (usernameTaken) {
      return err(
        new DomainError(
          'USERNAME_TAKEN',
          `Username "${cleanUsername}" is already in use for this brand.`,
          409,
        ),
      );
    }

    const codeCheck = await this.validateOptionalStaffCode(cmd.brandId, cmd.staffCode);
    if (!codeCheck.ok) return codeCheck;

    if (!target.branchExists) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found in this brand.', 404));
    }

    if (!target.roleExists) {
      return err(new DomainError('ROLE_NOT_FOUND', 'Staff role not found in this brand.', 404));
    }

    const ownerPolicyRes = assertBrandOwnerRolePolicy({
      targetRoleName: target.roleName,
      actorHasBrandOwnership: this.authz.hasPermission('brand:ownership:hold'),
    });
    if (!ownerPolicyRes.ok) return ownerPolicyRes;

    // TODO(subscription-adr): Enforces active plan eligibility once real entitlements replace DefaultAllowAllEntitlementAdapter.
    const entitlementSnapshot = await this.entitlements.getBrandEntitlements(cmd.brandId);
    const planCheck = assertPermissionsEntitled(
      target.rolePermissions,
      entitlementSnapshot.eligiblePermissions,
    );
    if (!planCheck.ok) return planCheck;

    const privilegeCheck = this.authz.assertCanDelegate(target.rolePermissions);
    if (!privilegeCheck.ok) return privilegeCheck;

    let pinHash: string | null = null;
    if (cmd.pin !== undefined) {
      const pinRes = validateNumericPin(cmd.pin);
      if (!pinRes.ok) return pinRes;
      pinHash = this.crypto.hashNumericPin(pinRes.value);
    }

    const staffId = crypto.randomUUID();
    const provRes = StaffMemberAggregate.provision(
      staffId,
      {
        brandId: cmd.brandId,
        fullName: cmd.fullName,
        preferredName: cmd.preferredName,
        username: cleanUsername,
        email: cmd.email,
        primaryPhone: cmd.primaryPhone,
        secondaryPhone: cmd.secondaryPhone,
        whatsappNumber: cmd.whatsappNumber,
        passwordHash: this.crypto.hashStaffPassword(cmd.password),
        staffCode: cmd.staffCode,
        pinHash,
        branchId: cmd.branchId,
        roleId: cmd.roleId,
        targetRoleName: target.roleName,
        actorHasBrandOwnership: this.authz.hasPermission('brand:ownership:hold'),
        primaryAddress: cmd.primaryAddress,
        secondaryAddress: cmd.secondaryAddress,
        avatarUrl: cmd.avatarUrl,
        idProofs: cmd.idProofs,
        designation: cmd.designation,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );

    if (!provRes.ok) return provRes;
    await this.committer.commit(provRes.value);

    const snap = provRes.value.snapshot;
    return ok({
      staffId,
      username: snap.username ?? cleanUsername,
      staffCode: snap.staffCode,
    });
  }
}
