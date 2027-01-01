import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import {
  type BrandPermission,
  type PermissionEffect,
  STAFF_SUSPENSION_REASON_MIN_LENGTH,
} from '@/core/domain/shared-types';
import type {
  PosStaffProfileUpdatedPayload,
  PosStaffProvisionedPayload,
  StaffBranchAccessAssignedPayload,
  StaffIdProofEntry,
  StaffIdProofInput,
  StaffOffboardedPayload,
  StaffPinConfiguredPayload,
  StaffReinstatedPayload,
  StaffSuspendedPayload,
} from '@/iam/domain/iam-events';
import {
  assertBrandOwnerRolePolicy,
  assertStaffLifecycleRankPolicy,
  assertStaffPermissionRiskPolicy,
  mergeStaffIdProofs,
  normalizeDirectAccessRules,
  normalizeOptionalText,
  normalizeStaffIdProofs,
} from '@/iam/domain/staff-access-policy';
import { type RiskPolicyLookupEntry, validateStaffCode } from '@/iam/domain/terminal-pairing';

export interface StaffMemberAggregateState {
  id: string;
  brandId: string;
  fullName: string;
  preferredName: string | null;
  username: string | null;
  email: string | null;
  primaryPhone: string | null;
  secondaryPhone: string | null;
  whatsappNumber: string | null;
  staffCode: string | null;
  pinHash: string | null;
  primaryRoleId: string | null;
  primaryAddress: string | null;
  secondaryAddress: string | null;
  avatarUrl: string | null;
  idProofs: readonly StaffIdProofEntry[];
  designation: string | null;
  isSuspended: boolean;
  isOffboarded: boolean;
}

function createEmptyStaffState(): StaffMemberAggregateState {
  return {
    id: '',
    brandId: '',
    fullName: '',
    preferredName: null,
    username: null,
    email: null,
    primaryPhone: null,
    secondaryPhone: null,
    whatsappNumber: null,
    staffCode: null,
    pinHash: null,
    primaryRoleId: null,
    primaryAddress: null,
    secondaryAddress: null,
    avatarUrl: null,
    idProofs: normalizeStaffIdProofs(null),
    designation: null,
    isSuspended: false,
    isOffboarded: false,
  };
}

// Event-sourced Aggregate Root governing brand staff provisioning, profile/ID proofs, PIN setup & RBAC access
export class StaffMemberAggregate extends AggregateRoot<StaffMemberAggregateState> {
  private constructor(id: string, state: StaffMemberAggregateState = createEmptyStaffState()) {
    super(id, 'StaffMemberAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): StaffMemberAggregate {
    return new StaffMemberAggregate(id);
  }

  // Domain factory: validates username, optional pre-hashed PIN/staffCode, profile & ID proofs and raises PosStaffProvisioned
  public static provision(
    staffId: string,
    params: {
      readonly brandId: string;
      readonly fullName: string;
      readonly preferredName?: string | null;
      readonly username: string;
      readonly email?: string | null;
      readonly primaryPhone?: string | null;
      readonly secondaryPhone?: string | null;
      readonly whatsappNumber?: string | null;
      readonly passwordHash: string;
      readonly staffCode?: string;
      readonly pinHash?: string | null;
      readonly branchId: string;
      readonly roleId: string;
      readonly targetRoleName?: string | null;
      readonly actorHasBrandOwnership?: boolean;
      readonly primaryAddress?: string | null;
      readonly secondaryAddress?: string | null;
      readonly avatarUrl?: string | null;
      readonly idProofs?: readonly (StaffIdProofInput | undefined)[];
      readonly designation?: string | null;
    },
    metadata: EventMetadata,
  ): Result<StaffMemberAggregate> {
    const policyRes = assertBrandOwnerRolePolicy({
      targetRoleName: params.targetRoleName,
      actorHasBrandOwnership: params.actorHasBrandOwnership,
    });
    if (!policyRes.ok) return policyRes;

    if (params.pinHash && params.staffCode === undefined) {
      return err(
        new DomainError(
          'MISSING_STAFF_CODE',
          'A numeric staffCode (e.g., 102) is required when setting an initial PIN.',
          400,
        ),
      );
    }

    let resolvedCode: string | null = null;
    if (params.staffCode !== undefined) {
      const codeRes = validateStaffCode(params.staffCode);
      if (!codeRes.ok) return codeRes;
      resolvedCode = codeRes.value;
    }

    const cleanUsername = params.username.trim().toLowerCase();
    const cleanEmail = normalizeOptionalText(params.email)?.toLowerCase() ?? null;
    const initialState = createEmptyStaffState();
    initialState.id = staffId;
    initialState.brandId = params.brandId;

    const agg = new StaffMemberAggregate(staffId, initialState);
    agg.raiseEvent<PosStaffProvisionedPayload>(
      'PosStaffProvisioned',
      {
        staffId,
        brandId: params.brandId,
        fullName: params.fullName.trim(),
        preferredName: normalizeOptionalText(params.preferredName),
        username: cleanUsername,
        email: cleanEmail,
        primaryPhone: normalizeOptionalText(params.primaryPhone),
        secondaryPhone: normalizeOptionalText(params.secondaryPhone),
        whatsappNumber: normalizeOptionalText(params.whatsappNumber),
        passwordHash: params.passwordHash,
        staffCode: resolvedCode,
        pinHash: params.pinHash ?? null,
        branchId: params.branchId,
        roleId: params.roleId,
        primaryAddress: normalizeOptionalText(params.primaryAddress),
        secondaryAddress: normalizeOptionalText(params.secondaryAddress),
        avatarUrl: normalizeOptionalText(params.avatarUrl),
        idProofs: mergeStaffIdProofs([], params.idProofs),
        designation: normalizeOptionalText(params.designation),
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );
    return ok(agg);
  }

  // Updates staff profile contact details, avatar URL, and immutable regional ID proofs array
  public updateProfile(
    params: {
      readonly fullName?: string;
      readonly preferredName?: string | null;
      readonly email?: string | null;
      readonly primaryPhone?: string | null;
      readonly secondaryPhone?: string | null;
      readonly whatsappNumber?: string | null;
      readonly primaryAddress?: string | null;
      readonly secondaryAddress?: string | null;
      readonly avatarUrl?: string | null;
      readonly idProofs?: readonly (StaffIdProofInput | undefined)[];
      readonly designation?: string | null;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const nextFullName =
      params.fullName !== undefined ? params.fullName.trim() : this.state.fullName;
    if (nextFullName.length <= 1) {
      return err(
        new DomainError('INVALID_NAME', 'Staff full name must be at least 2 characters.', 400),
      );
    }

    const nextEmail =
      params.email !== undefined
        ? (normalizeOptionalText(params.email)?.toLowerCase() ?? null)
        : this.state.email;

    this.raiseEvent<PosStaffProfileUpdatedPayload>(
      'PosStaffProfileUpdated',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        fullName: nextFullName,
        preferredName:
          params.preferredName !== undefined
            ? normalizeOptionalText(params.preferredName)
            : this.state.preferredName,
        email: nextEmail,
        primaryPhone:
          params.primaryPhone !== undefined
            ? normalizeOptionalText(params.primaryPhone)
            : this.state.primaryPhone,
        secondaryPhone:
          params.secondaryPhone !== undefined
            ? normalizeOptionalText(params.secondaryPhone)
            : this.state.secondaryPhone,
        whatsappNumber:
          params.whatsappNumber !== undefined
            ? normalizeOptionalText(params.whatsappNumber)
            : this.state.whatsappNumber,
        primaryAddress:
          params.primaryAddress !== undefined
            ? normalizeOptionalText(params.primaryAddress)
            : this.state.primaryAddress,
        secondaryAddress:
          params.secondaryAddress !== undefined
            ? normalizeOptionalText(params.secondaryAddress)
            : this.state.secondaryAddress,
        avatarUrl:
          params.avatarUrl !== undefined
            ? normalizeOptionalText(params.avatarUrl)
            : this.state.avatarUrl,
        idProofs: mergeStaffIdProofs(this.state.idProofs, params.idProofs),
        designation:
          params.designation !== undefined
            ? normalizeOptionalText(params.designation)
            : this.state.designation,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Normalizes direct permissions and temporal ALLOW/DENY rules and raises StaffBranchAccessAssigned
  public assignBranchAccess(
    params: {
      readonly branchId: string;
      readonly roleId: string;
      readonly currentRoleName?: string | null;
      readonly targetRoleName?: string | null;
      readonly actorHasBrandOwnership?: boolean;
      readonly isPrimary?: boolean;
      readonly directPermissions?: readonly BrandPermission[];
      readonly directRules?: readonly {
        readonly permission: BrandPermission;
        readonly effect?: PermissionEffect;
        readonly reason?: string;
        readonly validFrom?: string;
        readonly expiresAt?: string;
      }[];
      readonly consentAcknowledged?: boolean;
      readonly auditReason?: string | null;
      readonly riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>;
    },
    metadata: EventMetadata,
  ): Result<{
    readonly allowDirectPermissions: readonly BrandPermission[];
  }> {
    const policyRes = assertBrandOwnerRolePolicy({
      currentRoleName: params.currentRoleName,
      targetRoleName: params.targetRoleName,
      actorHasBrandOwnership: params.actorHasBrandOwnership,
    });
    if (!policyRes.ok) return policyRes;

    const normalizedRules = normalizeDirectAccessRules(
      params.directPermissions,
      params.directRules,
    );
    const allowDirectPermissions = normalizedRules
      .filter((r) => r.effect === 'ALLOW')
      .map((r) => r.permission);

    const riskRes = assertStaffPermissionRiskPolicy({
      allowDirectPermissions,
      consentAcknowledged: params.consentAcknowledged,
      auditReason: params.auditReason,
      riskPolicies: params.riskPolicies,
    });
    if (!riskRes.ok) return riskRes;

    this.raiseEvent<StaffBranchAccessAssignedPayload>(
      'StaffBranchAccessAssigned',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        branchId: params.branchId,
        roleId: params.roleId,
        isPrimary: params.isPrimary,
        directRules: normalizedRules,
        consentAcknowledged: params.consentAcknowledged,
        auditReason: riskRes.value || null,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok({
      allowDirectPermissions,
    });
  }

  // Suspends an active staff account within the brand, revoking login & PIN unlock immediately
  public suspend(
    params: {
      readonly suspendedByActorId: string;
      readonly suspensionReason: string;
      readonly isSelf?: boolean;
      readonly isPlatformAdmin?: boolean;
      readonly actorHasBrandOwnership?: boolean;
      readonly targetRoleName?: string | null;
    },
    metadata: EventMetadata,
    now: Date = new Date(),
  ): Result<void> {
    const rankRes = assertStaffLifecycleRankPolicy({
      action: 'SUSPEND',
      isSelf: params.isSelf,
      isPlatformAdmin: params.isPlatformAdmin,
      actorHasBrandOwnership: params.actorHasBrandOwnership,
      targetRoleName: params.targetRoleName,
    });
    if (!rankRes.ok) return rankRes;

    if (this.state.isOffboarded) {
      return err(new DomainError('STAFF_NOT_FOUND', 'Staff member has been deleted.', 404));
    }
    if (this.state.isSuspended) {
      return err(
        new DomainError('STAFF_ALREADY_SUSPENDED', 'Staff member is already suspended.', 409),
      );
    }

    const cleanReason = params.suspensionReason.trim();
    if (cleanReason.length < STAFF_SUSPENSION_REASON_MIN_LENGTH) {
      return err(
        new DomainError(
          'SUSPENSION_REASON_REQUIRED',
          `A suspension reason (minimum ${STAFF_SUSPENSION_REASON_MIN_LENGTH} characters) is required.`,
          400,
        ),
      );
    }

    this.raiseEvent<StaffSuspendedPayload>(
      'StaffSuspended',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        suspendedByActorId: params.suspendedByActorId,
        suspensionReason: cleanReason,
        suspendedAt: now.toISOString(),
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Reinstates a suspended staff account back to active status
  public reinstate(
    params: {
      readonly reinstatedByActorId: string;
      readonly auditReason?: string | null;
      readonly isPlatformAdmin?: boolean;
      readonly actorHasBrandOwnership?: boolean;
      readonly targetRoleName?: string | null;
    },
    metadata: EventMetadata,
    now: Date = new Date(),
  ): Result<void> {
    const rankRes = assertStaffLifecycleRankPolicy({
      action: 'REINSTATE',
      isPlatformAdmin: params.isPlatformAdmin,
      actorHasBrandOwnership: params.actorHasBrandOwnership,
      targetRoleName: params.targetRoleName,
    });
    if (!rankRes.ok) return rankRes;

    if (this.state.isOffboarded) {
      return err(new DomainError('STAFF_NOT_FOUND', 'Staff member has been offboarded.', 404));
    }
    if (!this.state.isSuspended) {
      return err(new DomainError('STAFF_NOT_SUSPENDED', 'Staff member is not suspended.', 409));
    }

    this.raiseEvent<StaffReinstatedPayload>(
      'StaffReinstated',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        reinstatedByActorId: params.reinstatedByActorId,
        auditReason: normalizeOptionalText(params.auditReason),
        reinstatedAt: now.toISOString(),
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  public offboard(
    params: {
      readonly offboardedByActorId: string;
      readonly isSelf?: boolean;
      readonly isPlatformAdmin?: boolean;
      readonly actorHasBrandOwnership?: boolean;
      readonly targetRoleName?: string | null;
    },
    metadata: EventMetadata,
    now: Date = new Date(),
  ): Result<void> {
    const rankRes = assertStaffLifecycleRankPolicy({
      action: 'OFFBOARD',
      isSelf: params.isSelf,
      isPlatformAdmin: params.isPlatformAdmin,
      actorHasBrandOwnership: params.actorHasBrandOwnership,
      targetRoleName: params.targetRoleName,
    });
    if (!rankRes.ok) return rankRes;

    if (this.state.isOffboarded) return ok(undefined);
    this.raiseEvent<StaffOffboardedPayload>(
      'StaffOffboarded',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        offboardedByActorId: params.offboardedByActorId,
        offboardedAt: now.toISOString(),
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Validates numeric staff code, records pre-hashed PIN, and raises StaffPinConfigured
  public configurePin(
    params: {
      readonly requestedCode?: string;
      readonly pinHash: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    let targetCode = this.state.staffCode;
    if (params.requestedCode !== undefined) {
      const codeRes = validateStaffCode(params.requestedCode);
      if (!codeRes.ok) return codeRes;
      targetCode = codeRes.value;
    }

    if (!targetCode) {
      return err(
        new DomainError(
          'MISSING_STAFF_CODE',
          'A numeric staffCode (e.g., 101) is required before setting a PIN.',
          400,
        ),
      );
    }

    this.raiseEvent<StaffPinConfiguredPayload>(
      'StaffPinConfigured',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        staffCode: targetCode,
        pinHash: params.pinHash,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );
    return ok(undefined);
  }

  // Captures a memento snapshot every 5 aggregate versions
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  // Deterministic event-sourcing state reducer
  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'PosStaffProvisioned') {
      const p = event.payload as PosStaffProvisionedPayload;
      this.state.id = p.staffId;
      this.state.brandId = p.brandId;
      this.state.fullName = p.fullName;
      this.state.preferredName = p.preferredName;
      this.state.username = p.username;
      this.state.email = p.email;
      this.state.primaryPhone = p.primaryPhone;
      this.state.secondaryPhone = p.secondaryPhone;
      this.state.whatsappNumber = p.whatsappNumber;
      this.state.staffCode = p.staffCode;
      this.state.pinHash = p.pinHash;
      this.state.primaryRoleId = p.roleId;
      this.state.primaryAddress = p.primaryAddress;
      this.state.secondaryAddress = p.secondaryAddress;
      this.state.avatarUrl = p.avatarUrl;
      this.state.idProofs = normalizeStaffIdProofs(p.idProofs);
      this.state.designation = p.designation;
    } else if (event.eventType === 'PosStaffProfileUpdated') {
      const p = event.payload as PosStaffProfileUpdatedPayload;
      this.state.fullName = p.fullName;
      this.state.preferredName = p.preferredName;
      this.state.email = p.email;
      this.state.primaryPhone = p.primaryPhone;
      this.state.secondaryPhone = p.secondaryPhone;
      this.state.whatsappNumber = p.whatsappNumber;
      this.state.primaryAddress = p.primaryAddress;
      this.state.secondaryAddress = p.secondaryAddress;
      this.state.avatarUrl = p.avatarUrl;
      this.state.idProofs = normalizeStaffIdProofs(p.idProofs);
      this.state.designation = p.designation;
    } else if (event.eventType === 'StaffBranchAccessAssigned') {
      const p = event.payload as StaffBranchAccessAssignedPayload;
      this.state.primaryRoleId = p.roleId;
    } else if (event.eventType === 'StaffSuspended') {
      this.state.isSuspended = true;
    } else if (event.eventType === 'StaffReinstated') {
      this.state.isSuspended = false;
    } else if (event.eventType === 'StaffOffboarded') {
      this.state.isOffboarded = true;
    } else if (event.eventType === 'StaffPinConfigured') {
      const p = event.payload as StaffPinConfiguredPayload;
      this.state.staffCode = p.staffCode;
      this.state.pinHash = p.pinHash;
    }
  }

  public get snapshot(): StaffMemberAggregateState {
    return this.state;
  }
}
