import type { PosDeviceStatus, TerminalMode } from '@foodapp/db';
import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { ok, type Result } from '@/core/domain/result';
import {
  generateDeviceCode,
  generateDeviceSecretToken,
  hashDeviceSecretToken,
} from '@/iam/domain/device-pairing';
import type {
  DeviceProvisioningFulfilledPayload,
  DeviceProvisioningRequestedPayload,
  PosDevicePairedPayload,
  PosDeviceRevokedPayload,
} from '@/iam/domain/iam-events';

export interface PosDeviceAggregateState {
  id: string;
  brandId: string;
  branchId: string;
  deviceCode: string;
  terminalLabel: string;
  terminalMode: TerminalMode;
  status: PosDeviceStatus;
  pairedByStaffId: string | null;
  revokedAt: string | null;
  revokedByStaffId: string | null;
}

function createEmptyDeviceState(): PosDeviceAggregateState {
  return {
    id: '',
    brandId: '',
    branchId: '',
    deviceCode: '',
    terminalLabel: '',
    terminalMode: 'POS',
    status: 'ACTIVE',
    pairedByStaffId: null,
    revokedAt: null,
    revokedByStaffId: null,
  };
}

// Event-sourced Aggregate Root governing POS terminal pairing, re-binding, and revocation
export class PosDeviceAggregate extends AggregateRoot<PosDeviceAggregateState> {
  private constructor(id: string, state: PosDeviceAggregateState = createEmptyDeviceState()) {
    super(id, 'PosDeviceAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): PosDeviceAggregate {
    return new PosDeviceAggregate(id);
  }

  // Pairs a new terminal or rotates credentials on an existing terminal, returning the raw cookie secret
  public static pair(
    deviceId: string,
    params: {
      readonly brandId: string;
      readonly branchId: string;
      readonly existingDeviceCode?: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly pairedByStaffId: string;
      readonly isRebind: boolean;
    },
    metadata: EventMetadata,
  ): Result<{
    readonly aggregate: PosDeviceAggregate;
    readonly rawDeviceToken: string;
  }> {
    const rawDeviceToken = generateDeviceSecretToken();
    const tokenHash = hashDeviceSecretToken(rawDeviceToken);
    const deviceCode = params.existingDeviceCode ?? generateDeviceCode();

    const initialState = createEmptyDeviceState();
    initialState.id = deviceId;
    initialState.brandId = params.brandId;
    initialState.branchId = params.branchId;

    const agg = new PosDeviceAggregate(deviceId, initialState);
    agg.raiseEvent<PosDevicePairedPayload>(
      'PosDevicePaired',
      {
        deviceId,
        brandId: params.brandId,
        branchId: params.branchId,
        deviceCode,
        terminalLabel: params.terminalLabel.trim(),
        terminalMode: params.terminalMode,
        tokenHash,
        pairedByStaffId: params.pairedByStaffId,
        isRebind: params.isRebind,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );

    return ok({
      aggregate: agg,
      rawDeviceToken,
    });
  }

  // Immediately revokes a paired terminal (idempotent no-op if already REVOKED)
  public revoke(
    revokedByStaffId: string,
    metadata: EventMetadata,
    now: Date = new Date(),
  ): Result<void> {
    if (this.state.status === 'REVOKED') {
      return ok(undefined);
    }

    this.raiseEvent<PosDeviceRevokedPayload>(
      'PosDeviceRevoked',
      {
        deviceId: this.id,
        brandId: this.state.brandId,
        branchId: this.state.branchId,
        revokedByStaffId,
        revokedAt: now.toISOString(),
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
    if (event.eventType === 'PosDevicePaired') {
      const p = event.payload as PosDevicePairedPayload;
      this.state.id = p.deviceId;
      this.state.brandId = p.brandId;
      this.state.branchId = p.branchId;
      this.state.deviceCode = p.deviceCode;
      this.state.terminalLabel = p.terminalLabel;
      this.state.terminalMode = p.terminalMode;
      this.state.status = 'ACTIVE';
      this.state.pairedByStaffId = p.pairedByStaffId;
    } else if (event.eventType === 'PosDeviceRevoked') {
      const p = event.payload as PosDeviceRevokedPayload;
      this.state.status = 'REVOKED';
      this.state.revokedByStaffId = p.revokedByStaffId;
      this.state.revokedAt = p.revokedAt;
    }
  }

  public get snapshot(): Readonly<PosDeviceAggregateState> {
    return this.state;
  }
}

export interface DeviceProvisioningState {
  id: string;
  brandId: string;
  branchId: string;
  requestedByStaffId: string;
  quantity: number;
  terminalMode: TerminalMode;
  status: 'REQUESTED' | 'PRE_PROVISIONED';
}

// Event-sourced Aggregate Root governing branch hardware provisioning requests and admin fulfillment
export class DeviceProvisioningAggregate extends AggregateRoot<DeviceProvisioningState> {
  private constructor(id: string, state: DeviceProvisioningState) {
    super(id, 'DeviceProvisioningAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): DeviceProvisioningAggregate {
    return new DeviceProvisioningAggregate(id, {
      id,
      brandId: '',
      branchId: '',
      requestedByStaffId: '',
      quantity: 1,
      terminalMode: 'POS',
      status: 'REQUESTED',
    });
  }

  // Domain factory: clamps requested quantity (1-25) and raises DeviceProvisioningRequested
  public static submitRequest(
    requestId: string,
    params: {
      readonly brandId: string;
      readonly branchId: string;
      readonly requestedByStaffId: string;
      readonly quantity?: number;
      readonly terminalMode?: TerminalMode;
      readonly hardwareNotes?: string | null;
      readonly shippingAddress: string;
    },
    metadata: EventMetadata,
  ): Result<DeviceProvisioningAggregate> {
    const clampedQty = Math.max(1, Math.min(25, params.quantity ?? 1));
    const mode = params.terminalMode ?? 'POS';
    const agg = new DeviceProvisioningAggregate(requestId, {
      id: requestId,
      brandId: params.brandId,
      branchId: params.branchId,
      requestedByStaffId: params.requestedByStaffId,
      quantity: clampedQty,
      terminalMode: mode,
      status: 'REQUESTED',
    });

    agg.raiseEvent<DeviceProvisioningRequestedPayload>(
      'DeviceProvisioningRequested',
      {
        requestId,
        brandId: params.brandId,
        branchId: params.branchId,
        requestedByStaffId: params.requestedByStaffId,
        quantity: clampedQty,
        terminalMode: mode,
        hardwareNotes: params.hardwareNotes?.trim() || null,
        shippingAddress: params.shippingAddress.trim(),
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );

    return ok(agg);
  }

  // Generates pre-provisioned terminal credentials and transitions request to PRE_PROVISIONED
  public fulfill(
    params: {
      readonly branchName: string;
      readonly labelPrefix?: string;
      readonly deviceIds: readonly string[];
      readonly fulfilledByPlatformUserId: string;
    },
    metadata: EventMetadata,
  ): Result<
    readonly {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly rawDeviceToken: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
    }[]
  > {
    const count = params.deviceIds.length;
    const prefix = params.labelPrefix?.trim() || `${params.branchName} ${this.state.terminalMode}`;
    const issued: {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly rawDeviceToken: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
    }[] = [];
    const eventDevices: {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly tokenHash: string;
      readonly pairedByStaffId: string;
    }[] = [];

    for (let i = 0; i < count; i += 1) {
      const deviceId = params.deviceIds[i] ?? '';
      const rawDeviceToken = generateDeviceSecretToken();
      const tokenHash = hashDeviceSecretToken(rawDeviceToken);
      const deviceCode = generateDeviceCode();
      const terminalLabel = count === 1 ? prefix : `${prefix} #${i + 1}`;

      issued.push({
        deviceId,
        deviceCode,
        rawDeviceToken,
        terminalLabel,
        terminalMode: this.state.terminalMode,
      });
      eventDevices.push({
        deviceId,
        deviceCode,
        terminalLabel,
        terminalMode: this.state.terminalMode,
        tokenHash,
        pairedByStaffId: this.state.requestedByStaffId,
      });
    }

    this.raiseEvent<DeviceProvisioningFulfilledPayload>(
      'DeviceProvisioningFulfilled',
      {
        requestId: this.id,
        brandId: this.state.brandId,
        branchId: this.state.branchId,
        fulfilledByPlatformUserId: params.fulfilledByPlatformUserId,
        devices: eventDevices,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId,
      },
    );

    return ok(issued);
  }

  // Captures a memento snapshot every 5 aggregate versions
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  // Deterministic event-sourcing state reducer
  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'DeviceProvisioningRequested') {
      const p = event.payload as DeviceProvisioningRequestedPayload;
      this.state.brandId = p.brandId;
      this.state.branchId = p.branchId;
      this.state.requestedByStaffId = p.requestedByStaffId;
      this.state.quantity = p.quantity;
      this.state.terminalMode = p.terminalMode;
      this.state.status = 'REQUESTED';
    } else if (event.eventType === 'DeviceProvisioningFulfilled') {
      this.state.status = 'PRE_PROVISIONED';
    }
  }

  public get snapshot(): Readonly<DeviceProvisioningState> {
    return this.state;
  }
}
