import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { PLATFORM_ADMIN_PERMISSIONS, type PlatformPermission } from '@/core/domain/shared-types';

const VALID_PLATFORM_PERMS = new Set<string>(PLATFORM_ADMIN_PERMISSIONS);

export function sanitizePlatformPermissions(perms: readonly string[]): PlatformPermission[] {
  return Array.from(new Set(perms)).filter((p): p is PlatformPermission =>
    VALID_PLATFORM_PERMS.has(p),
  );
}

export interface PlatformRoleCreatedPayload {
  readonly roleId: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly PlatformPermission[];
}

export interface PlatformRoleUpdatedPayload {
  readonly roleId: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly PlatformPermission[];
}

export interface PlatformRoleDeletedPayload {
  readonly roleId: string;
}

export interface PlatformRoleAggregateState {
  id: string;
  name: string;
  description: string | null;
  isSystemRole: boolean;
  permissions: PlatformPermission[];
  isDeleted: boolean;
}

function createEmptyPlatformRoleState(): PlatformRoleAggregateState {
  return {
    id: '',
    name: '',
    description: null,
    isSystemRole: false,
    permissions: [],
    isDeleted: false,
  };
}

// Event-sourced Aggregate Root governing custom and system platform roles (Super Admin, Finance, Legal, Support Ops)
export class PlatformRoleAggregate extends AggregateRoot<PlatformRoleAggregateState> {
  private constructor(
    id: string,
    state: PlatformRoleAggregateState = createEmptyPlatformRoleState(),
  ) {
    super(id, 'PlatformRoleAggregate', state);
  }

  public static empty(id: string): PlatformRoleAggregate {
    return new PlatformRoleAggregate(id);
  }

  public static fromSnapshot(id: string, state: PlatformRoleAggregateState): PlatformRoleAggregate {
    return new PlatformRoleAggregate(id, structuredClone(state));
  }

  public static createCustom(
    roleId: string,
    params: {
      readonly name: string;
      readonly description?: string | null;
      readonly permissions: readonly string[];
    },
    metadata: EventMetadata,
  ): Result<PlatformRoleAggregate> {
    const cleanName = params.name.trim().toUpperCase();
    if (cleanName.length < 3) {
      return err(
        new DomainError(
          'INVALID_PLATFORM_ROLE_NAME',
          'Platform role name must be at least 3 characters.',
          400,
        ),
      );
    }
    if (cleanName === 'PLATFORM_SUPER_ADMIN') {
      return err(
        new DomainError(
          'RESERVED_ROLE_NAME',
          'PLATFORM_SUPER_ADMIN is reserved by the platform.',
          403,
        ),
      );
    }

    const cleanPerms = sanitizePlatformPermissions(params.permissions);
    if (cleanPerms.length === 0) {
      return err(
        new DomainError(
          'INVALID_PERMISSIONS',
          'At least one valid platform permission is required.',
          400,
        ),
      );
    }

    const initialState = createEmptyPlatformRoleState();
    initialState.id = roleId;
    const agg = new PlatformRoleAggregate(roleId, initialState);
    agg.raiseEvent<PlatformRoleCreatedPayload>(
      'PlatformRoleCreated',
      {
        roleId,
        name: cleanName,
        description: params.description?.trim() || null,
        permissions: cleanPerms,
      },
      metadata,
    );
    return ok(agg);
  }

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
          'Predefined system platform roles cannot be edited.',
          403,
        ),
      );
    }
    const cleanPerms = sanitizePlatformPermissions(params.permissions);
    if (cleanPerms.length === 0) {
      return err(
        new DomainError(
          'INVALID_PERMISSIONS',
          'At least one valid platform permission is required.',
          400,
        ),
      );
    }
    const nextName = params.name ? params.name.trim().toUpperCase() : this.state.name;
    this.raiseEvent<PlatformRoleUpdatedPayload>(
      'PlatformRoleUpdated',
      {
        roleId: this.id,
        name: nextName,
        description: params.description !== undefined ? params.description : this.state.description,
        permissions: cleanPerms,
      },
      metadata,
    );
    return ok(undefined);
  }

  public softDelete(hasActiveAssignments: boolean, metadata: EventMetadata): Result<void> {
    if (this.state.isSystemRole) {
      return err(
        new DomainError(
          'SYSTEM_ROLE_LOCKED',
          'Predefined system platform roles cannot be deleted.',
          403,
        ),
      );
    }
    if (hasActiveAssignments) {
      return err(
        new DomainError(
          'ROLE_IN_USE',
          'Cannot delete platform role while staff members are assigned to it.',
          409,
        ),
      );
    }
    this.raiseEvent<PlatformRoleDeletedPayload>(
      'PlatformRoleDeleted',
      {
        roleId: this.id,
      },
      metadata,
    );
    return ok(undefined);
  }

  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'PlatformRoleCreated') {
      const p = event.payload as PlatformRoleCreatedPayload;
      this.state.id = p.roleId;
      this.state.name = p.name;
      this.state.description = p.description;
      this.state.isSystemRole = false;
      this.state.permissions = Array.from(p.permissions);
    } else if (event.eventType === 'PlatformRoleUpdated') {
      const p = event.payload as PlatformRoleUpdatedPayload;
      this.state.name = p.name;
      this.state.description = p.description;
      this.state.permissions = Array.from(p.permissions);
    } else if (event.eventType === 'PlatformRoleDeleted') {
      this.state.isDeleted = true;
    }
  }

  public get snapshot(): Readonly<PlatformRoleAggregateState> {
    return this.state;
  }

  public override shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }
}
