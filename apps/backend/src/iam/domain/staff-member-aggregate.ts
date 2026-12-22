import * as crypto from 'node:crypto';
import { type PermissionEffect, TENANT_PERMISSIONS, type TenantPermission } from '@foodapp/db';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { hashNumericPin, validateNumericPin, validateStaffCode } from '@/iam/domain/device-pairing';
import type {
  NormalizedDirectPermissionRule,
  PosStaffProvisionedPayload,
  StaffBranchAccessAssignedPayload,
  StaffPinConfiguredPayload,
} from '@/iam/domain/iam-events';
import { sanitizeTenantPermissions } from '@/iam/domain/staff-role-aggregate';

const VALID_TENANT_PERMS = new Set<string>(TENANT_PERMISSIONS);

function hashStaffPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export interface StaffMemberAggregateState {
  id: string;
  brandId: string;
  name: string;
  username: string | null;
  staffCode: string | null;
  pinHash: string | null;
  primaryRoleId: string | null;
}

function createEmptyStaffState(): StaffMemberAggregateState {
  return {
    id: '',
    brandId: '',
    name: '',
    username: null,
    staffCode: null,
    pinHash: null,
    primaryRoleId: null,
  };
}

// Event-sourced Aggregate Root governing brand staff provisioning, PIN setup, and branch RBAC access
export class StaffMemberAggregate extends AggregateRoot<StaffMemberAggregateState> {
  private constructor(id: string, state: StaffMemberAggregateState = createEmptyStaffState()) {
    super(id, 'StaffMemberAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): StaffMemberAggregate {
    return new StaffMemberAggregate(id);
  }

  // Domain factory: validates username & optional PIN/staffCode and raises PosStaffProvisioned
  public static provision(
    staffId: string,
    params: {
      readonly brandId: string;
      readonly name: string;
      readonly username: string;
      readonly password: string;
      readonly staffCode?: string;
      readonly pin?: string;
      readonly branchId: string;
      readonly roleId: string;
    },
    metadata: EventMetadata,
  ): Result<StaffMemberAggregate> {
    if (params.pin !== undefined && params.staffCode === undefined) {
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

    let resolvedPinHash: string | null = null;
    if (params.pin !== undefined) {
      const pinRes = validateNumericPin(params.pin);
      if (!pinRes.ok) return pinRes;
      resolvedPinHash = hashNumericPin(pinRes.value);
    }

    const cleanUsername = params.username.trim().toLowerCase();
    const initialState = createEmptyStaffState();
    initialState.id = staffId;
    initialState.brandId = params.brandId;

    const agg = new StaffMemberAggregate(staffId, initialState);
    agg.raiseEvent<PosStaffProvisionedPayload>(
      'PosStaffProvisioned',
      {
        staffId,
        brandId: params.brandId,
        name: params.name.trim(),
        username: cleanUsername,
        passwordHash: hashStaffPassword(params.password),
        staffCode: resolvedCode,
        pinHash: resolvedPinHash,
        branchId: params.branchId,
        roleId: params.roleId,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );

    return ok(agg);
  }

  // Normalizes direct permissions and temporal ALLOW/DENY rules and raises StaffBranchAccessAssigned
  public assignBranchAccess(
    params: {
      readonly branchId: string;
      readonly roleId: string;
      readonly isPrimary?: boolean;
      readonly directPermissions?: readonly TenantPermission[];
      readonly directRules?: readonly {
        readonly permission: TenantPermission;
        readonly effect?: PermissionEffect;
        readonly reason?: string;
        readonly validFrom?: string;
        readonly expiresAt?: string;
      }[];
    },
    metadata: EventMetadata,
  ): Result<{
    readonly allowDirectPermissions: readonly TenantPermission[];
  }> {
    const byPerm = new Map<TenantPermission, NormalizedDirectPermissionRule>();

    for (const perm of sanitizeTenantPermissions(params.directPermissions ?? [])) {
      byPerm.set(perm, {
        permission: perm,
        effect: 'ALLOW',
        reason: null,
        validFrom: null,
        expiresAt: null,
      });
    }

    for (const rule of params.directRules ?? []) {
      if (!VALID_TENANT_PERMS.has(rule.permission)) continue;
      byPerm.set(rule.permission, {
        permission: rule.permission,
        effect: rule.effect ?? 'ALLOW',
        reason: rule.reason?.trim() ?? null,
        validFrom: rule.validFrom ?? null,
        expiresAt: rule.expiresAt ?? null,
      });
    }

    const normalizedRules = Array.from(byPerm.values());
    const allowDirectPermissions = normalizedRules
      .filter((r) => r.effect === 'ALLOW')
      .map((r) => r.permission);

    this.raiseEvent<StaffBranchAccessAssignedPayload>(
      'StaffBranchAccessAssigned',
      {
        staffId: this.id,
        brandId: this.state.brandId,
        branchId: params.branchId,
        roleId: params.roleId,
        isPrimary: params.isPrimary,
        directRules: normalizedRules,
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

  // Validates numeric staff code and PIN format, hashes PIN, and raises StaffPinConfigured
  public configurePin(
    params: {
      readonly requestedCode?: string;
      readonly pin: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const pinRes = validateNumericPin(params.pin);
    if (!pinRes.ok) return pinRes;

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
        pinHash: hashNumericPin(pinRes.value),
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
      this.state.name = p.name;
      this.state.username = p.username;
      this.state.staffCode = p.staffCode;
      this.state.pinHash = p.pinHash;
      this.state.primaryRoleId = p.roleId;
    } else if (event.eventType === 'StaffBranchAccessAssigned') {
      const p = event.payload as StaffBranchAccessAssignedPayload;
      this.state.primaryRoleId = p.roleId;
    } else if (event.eventType === 'StaffPinConfigured') {
      const p = event.payload as StaffPinConfiguredPayload;
      this.state.staffCode = p.staffCode;
      this.state.pinHash = p.pinHash;
    }
  }

  public get snapshot(): Readonly<StaffMemberAggregateState> {
    return this.state;
  }
}
