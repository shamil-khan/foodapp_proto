import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import {
  BRAND_OWNER_ROLE_NAME,
  BRAND_PERMISSIONS,
  type BrandPermission,
} from '@/core/domain/shared-types';
import type {
  StaffRoleCreatedPayload,
  StaffRoleDeletedPayload,
  StaffRoleUpdatedPayload,
} from '@/iam/domain/iam-events';
import {
  extractAuditReasonRequiredPermissions,
  extractConsentRequiredPermissions,
  type RiskPolicyLookupEntry,
} from '@/iam/domain/terminal-pairing';

const VALID_BRAND_PERMS = new Set<string>(BRAND_PERMISSIONS);

// Filters raw permission strings against the authoritative tenant permission catalog
export function sanitizeBrandPermissions(perms: readonly string[]): BrandPermission[] {
  return Array.from(new Set(perms)).filter((p): p is BrandPermission => VALID_BRAND_PERMS.has(p));
}

// Enforces explicit manager consent & audit reason when newly granted rights hit high-risk tiers
function assertRoleRiskPolicy(params: {
  readonly newlyAddedPermissions: readonly BrandPermission[];
  readonly consentAcknowledged?: boolean;
  readonly auditReason?: string | null;
  readonly riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>;
}): Result<void> {
  if (params.newlyAddedPermissions.length === 0) return ok(undefined);

  const consentPerms = extractConsentRequiredPermissions(
    params.newlyAddedPermissions,
    params.riskPolicies,
  );
  if (consentPerms.length > 0 && !params.consentAcknowledged) {
    return err(
      new DomainError(
        'RISK_CONSENT_REQUIRED',
        `Explicit manager consent is required before granting elevated permissions: ${consentPerms.join(', ')}`,
        400,
      ),
    );
  }

  const auditPerms = extractAuditReasonRequiredPermissions(
    params.newlyAddedPermissions,
    params.riskPolicies,
  );
  const cleanReason = params.auditReason?.trim() ?? '';
  if (auditPerms.length > 0 && cleanReason.length < 3) {
    return err(
      new DomainError(
        'AUDIT_REASON_REQUIRED',
        `An audit reason (minimum 3 characters) is required when granting: ${auditPerms.join(', ')}`,
        400,
      ),
    );
  }

  return ok(undefined);
}

export interface StaffRoleAggregateState {
  id: string;
  brandId: string;
  name: string;
  description: string | null;
  isSystemRole: boolean;
  permissions: BrandPermission[];
  isDeleted: boolean;
}

function createEmptyRoleState(): StaffRoleAggregateState {
  return {
    id: '',
    brandId: '',
    name: '',
    description: null,
    isSystemRole: false,
    permissions: [],
    isDeleted: false,
  };
}

// Event-sourced Aggregate Root governing custom and system RBAC roles within a brand
export class StaffRoleAggregate extends AggregateRoot<StaffRoleAggregateState> {
  private constructor(id: string, state: StaffRoleAggregateState = createEmptyRoleState()) {
    super(id, 'StaffRoleAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): StaffRoleAggregate {
    return new StaffRoleAggregate(id);
  }

  // Domain factory: validates role name, rights, and 4-tier risk governance and raises StaffRoleCreated
  public static createCustom(
    roleId: string,
    params: {
      readonly brandId: string;
      readonly name: string;
      readonly description?: string;
      readonly permissions: readonly string[];
      readonly consentAcknowledged?: boolean;
      readonly auditReason?: string | null;
      readonly riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>;
    },
    metadata: EventMetadata,
  ): Result<StaffRoleAggregate> {
    const cleanName = params.name.trim().toUpperCase();
    if (cleanName.length < 2) {
      return err(
        new DomainError('INVALID_ROLE_NAME', 'Role name must be at least 2 characters.', 400),
      );
    }

    // Reserve ownership role names so custom roles can never impersonate protected billing principals
    if (cleanName === BRAND_OWNER_ROLE_NAME) {
      return err(
        new DomainError(
          'RESERVED_ROLE_NAME',
          `Role name "${cleanName}" is reserved for protected brand ownership principals.`,
          403,
        ),
      );
    }

    const cleanPerms = sanitizeBrandPermissions(params.permissions);
    if (cleanPerms.length === 0) {
      return err(
        new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.', 400),
      );
    }

    const riskRes = assertRoleRiskPolicy({
      newlyAddedPermissions: cleanPerms,
      consentAcknowledged: params.consentAcknowledged,
      auditReason: params.auditReason,
      riskPolicies: params.riskPolicies,
    });
    if (!riskRes.ok) return riskRes;

    const initialState = createEmptyRoleState();
    initialState.id = roleId;
    initialState.brandId = params.brandId;

    const agg = new StaffRoleAggregate(roleId, initialState);
    agg.raiseEvent<StaffRoleCreatedPayload>(
      'StaffRoleCreated',
      {
        roleId,
        brandId: params.brandId,
        name: cleanName,
        description: params.description?.trim() ?? null,
        permissions: cleanPerms,
        consentAcknowledged: params.consentAcknowledged,
        auditReason: params.auditReason?.trim() || null,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );

    return ok(agg);
  }

  // Updates custom role name/permissions (blocks edits on predefined system roles)
  public updateCustom(
    params: {
      readonly name?: string;
      readonly description?: string | null;
      readonly permissions: readonly string[];
      readonly consentAcknowledged?: boolean;
      readonly auditReason?: string | null;
      readonly riskPolicies?: ReadonlyMap<string, RiskPolicyLookupEntry>;
    },
    metadata: EventMetadata,
  ): Result<void> {
    if (this.state.isSystemRole) {
      return err(
        new DomainError(
          'SYSTEM_ROLE_LOCKED',
          'Predefined system roles are immutable and cannot be edited.',
          403,
        ),
      );
    }

    const cleanPerms = sanitizeBrandPermissions(params.permissions);
    if (cleanPerms.length === 0) {
      return err(
        new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.', 400),
      );
    }

    const existingSet = new Set<BrandPermission>(this.state.permissions);
    const newlyAdded = cleanPerms.filter((perm) => !existingSet.has(perm));
    const riskRes = assertRoleRiskPolicy({
      newlyAddedPermissions: newlyAdded,
      consentAcknowledged: params.consentAcknowledged,
      auditReason: params.auditReason,
      riskPolicies: params.riskPolicies,
    });
    if (!riskRes.ok) return riskRes;

    const nextName = params.name ? params.name.trim().toUpperCase() : this.state.name;
    if (nextName === BRAND_OWNER_ROLE_NAME) {
      return err(
        new DomainError(
          'RESERVED_ROLE_NAME',
          `Role name "${nextName}" is reserved for protected brand ownership principals.`,
          403,
        ),
      );
    }
    const nextDescription =
      params.description !== undefined ? params.description : this.state.description;

    this.raiseEvent<StaffRoleUpdatedPayload>(
      'StaffRoleUpdated',
      {
        roleId: this.id,
        brandId: this.state.brandId,
        name: nextName,
        description: nextDescription,
        permissions: cleanPerms,
        consentAcknowledged: params.consentAcknowledged,
        auditReason: params.auditReason?.trim() || null,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );

    return ok(undefined);
  }

  // Soft-deletes a custom role if not system-locked and not actively assigned to staff
  public softDelete(hasActiveAssignments: boolean, metadata: EventMetadata): Result<void> {
    if (this.state.isSystemRole) {
      return err(
        new DomainError('SYSTEM_ROLE_LOCKED', 'Predefined system roles cannot be deleted.', 403),
      );
    }
    if (hasActiveAssignments) {
      return err(
        new DomainError(
          'ROLE_IN_USE',
          'Cannot delete role while active staff branch assignments use it.',
          409,
        ),
      );
    }

    this.raiseEvent<StaffRoleDeletedPayload>(
      'StaffRoleDeleted',
      {
        roleId: this.id,
        brandId: this.state.brandId,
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
    if (event.eventType === 'StaffRoleCreated') {
      const p = event.payload as StaffRoleCreatedPayload;
      this.state.id = p.roleId;
      this.state.brandId = p.brandId;
      this.state.name = p.name;
      this.state.description = p.description;
      this.state.isSystemRole = false;
      this.state.permissions = Array.from(p.permissions);
    } else if (event.eventType === 'StaffRoleUpdated') {
      const p = event.payload as StaffRoleUpdatedPayload;
      this.state.name = p.name;
      this.state.description = p.description;
      this.state.permissions = Array.from(p.permissions);
    } else if (event.eventType === 'StaffRoleDeleted') {
      this.state.isDeleted = true;
    }
  }

  public get snapshot(): Readonly<StaffRoleAggregateState> {
    return this.state;
  }
}
