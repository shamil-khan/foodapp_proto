import { TENANT_PERMISSIONS, type TenantPermission } from '@foodapp/db';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  StaffRoleCreatedPayload,
  StaffRoleDeletedPayload,
  StaffRoleUpdatedPayload,
} from '@/iam/domain/iam-events';

const VALID_TENANT_PERMS = new Set<string>(TENANT_PERMISSIONS);

// Filters raw permission strings against the authoritative tenant permission catalog
export function sanitizeTenantPermissions(perms: readonly string[]): TenantPermission[] {
  return Array.from(new Set(perms)).filter((p): p is TenantPermission => VALID_TENANT_PERMS.has(p));
}

export interface StaffRoleAggregateState {
  id: string;
  brandId: string;
  name: string;
  description: string | null;
  isSystemRole: boolean;
  permissions: TenantPermission[];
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

  // Domain factory: validates role name & rights and raises StaffRoleCreated
  public static createCustom(
    roleId: string,
    params: {
      readonly brandId: string;
      readonly name: string;
      readonly description?: string;
      readonly permissions: readonly string[];
    },
    metadata: EventMetadata,
  ): Result<StaffRoleAggregate> {
    const cleanName = params.name.trim().toUpperCase();
    if (cleanName.length < 2) {
      return err(
        new DomainError('INVALID_ROLE_NAME', 'Role name must be at least 2 characters.', 400),
      );
    }

    const cleanPerms = sanitizeTenantPermissions(params.permissions);
    if (cleanPerms.length === 0) {
      return err(
        new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.', 400),
      );
    }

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

    const cleanPerms = sanitizeTenantPermissions(params.permissions);
    if (cleanPerms.length === 0) {
      return err(
        new DomainError('INVALID_PERMISSIONS', 'At least one valid right is required.', 400),
      );
    }

    const nextName = params.name ? params.name.trim().toUpperCase() : this.state.name;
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
