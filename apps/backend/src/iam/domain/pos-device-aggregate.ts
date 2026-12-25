import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { ok, type Result } from '@/core/domain/result';
import type { PosDeviceStatus, TerminalMode } from '@/core/domain/shared-types';
import { formatStationNumber, validateFourDigitStationNumber } from '@/iam/domain/device-pairing';
import type {
  DeviceProvisioningFulfilledPayload,
  DeviceProvisioningRequestedPayload,
  PosDevicePairedPayload,
  PosDeviceRevokedPayload,
  PosDeviceUnpairedPayload,
} from '@/iam/domain/iam-events';

export interface PosDeviceAggregateState {
  id: string;
  brandId: string;
  branchId: string;
  deviceCode: string;
  stationNumber: string;
  terminalLabel: string;
  terminalMode: TerminalMode;
  status: PosDeviceStatus;
  pairedByStaffId: string | null;
  hardwareId: string;
  hardwarePlatform: string;
  deviceModel: string | null;
  pairedIpAddress: string | null;
  assetTag: string | null;
  revokedAt: string | null;
  revokedByStaffId: string | null;
  isDeleted: boolean;
}

function createEmptyDeviceState(): PosDeviceAggregateState {
  return {
    id: '',
    brandId: '',
    branchId: '',
    deviceCode: '',
    stationNumber: '0001',
    terminalLabel: '',
    terminalMode: 'POS',
    status: 'ACTIVE',
    pairedByStaffId: null,
    hardwareId: '',
    hardwarePlatform: 'WEB',
    deviceModel: null,
    pairedIpAddress: null,
    assetTag: null,
    revokedAt: null,
    revokedByStaffId: null,
    isDeleted: false,
  };
}

// Event-sourced Aggregate Root governing POS terminal pairing, re-binding, revocation, and soft-delete unpairing
export class PosDeviceAggregate extends AggregateRoot<PosDeviceAggregateState> {
  private constructor(id: string, state: PosDeviceAggregateState = createEmptyDeviceState()) {
    super(id, 'PosDeviceAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): PosDeviceAggregate {
    return new PosDeviceAggregate(id);
  }

  // Pairs a new terminal or rotates credentials on an existing terminal using pre-generated credentials
  public static pair(
    deviceId: string,
    params: {
      readonly brandId: string;
      readonly branchId: string;
      readonly deviceCode: string;
      readonly tokenHash: string;
      readonly stationNumber: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly pairedByStaffId: string;
      readonly isRebind: boolean;
      readonly hardwareId: string;
      readonly hardwarePlatform?: string;
      readonly deviceModel?: string | null;
      readonly pairedIpAddress?: string | null;
      readonly assetTag?: string | null;
    },
    metadata: EventMetadata,
  ): Result<PosDeviceAggregate> {
    const stationRes = validateFourDigitStationNumber(params.stationNumber);
    if (!stationRes.ok) return stationRes;

    const { deviceCode, tokenHash } = params;
    const cleanHardwareId = params.hardwareId.trim() || `hw-${deviceId}`;
    const cleanPlatform = (params.hardwarePlatform ?? 'WEB').trim().toUpperCase() || 'WEB';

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
        stationNumber: stationRes.value,
        terminalLabel: params.terminalLabel.trim(),
        terminalMode: params.terminalMode,
        tokenHash,
        pairedByStaffId: params.pairedByStaffId,
        isRebind: params.isRebind,
        hardwareId: cleanHardwareId,
        hardwarePlatform: cleanPlatform,
        deviceModel: params.deviceModel?.trim() || null,
        pairedIpAddress: params.pairedIpAddress?.trim() || null,
        assetTag: params.assetTag?.trim() || null,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: params.brandId,
      },
    );

    return ok(agg);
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

  // Soft-deletes and revokes an active terminal on manager unpair so its stationNumber and label are freed
  public unpairAndSoftDelete(
    unpairedByStaffId: string,
    metadata: EventMetadata,
    now: Date = new Date(),
  ): Result<void> {
    if (this.state.isDeleted) {
      return ok(undefined);
    }

    this.raiseEvent<PosDeviceUnpairedPayload>(
      'PosDeviceUnpaired',
      {
        deviceId: this.id,
        brandId: this.state.brandId,
        branchId: this.state.branchId,
        unpairedByStaffId,
        unpairedAt: now.toISOString(),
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
      this.state.stationNumber = p.stationNumber;
      this.state.terminalLabel = p.terminalLabel;
      this.state.terminalMode = p.terminalMode;
      this.state.status = 'ACTIVE';
      this.state.pairedByStaffId = p.pairedByStaffId;
      this.state.hardwareId = p.hardwareId;
      this.state.hardwarePlatform = p.hardwarePlatform;
      this.state.deviceModel = p.deviceModel;
      this.state.pairedIpAddress = p.pairedIpAddress;
      this.state.assetTag = p.assetTag;
      this.state.isDeleted = false;
    } else if (event.eventType === 'PosDeviceRevoked') {
      const p = event.payload as PosDeviceRevokedPayload;
      this.state.status = 'REVOKED';
      this.state.revokedByStaffId = p.revokedByStaffId;
      this.state.revokedAt = p.revokedAt;
    } else if (event.eventType === 'PosDeviceUnpaired') {
      const p = event.payload as PosDeviceUnpairedPayload;
      this.state.status = 'REVOKED';
      this.state.revokedByStaffId = p.unpairedByStaffId;
      this.state.revokedAt = p.unpairedAt;
      this.state.isDeleted = true;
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

  // Assigns terminal labels to pre-generated device slots and transitions request to PRE_PROVISIONED
  public fulfill(
    params: {
      readonly branchName: string;
      readonly labelPrefix?: string;
      readonly deviceSlots: readonly {
        readonly deviceId: string;
        readonly deviceCode: string;
        readonly stationNumber: string;
        readonly tokenHash: string;
      }[];
      readonly fulfilledByPlatformUserId: string;
    },
    metadata: EventMetadata,
  ): Result<
    readonly {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly stationNumber: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
    }[]
  > {
    const count = params.deviceSlots.length;
    const prefix = params.labelPrefix?.trim() || `${params.branchName} ${this.state.terminalMode}`;
    const issued: {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly stationNumber: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
    }[] = [];
    const eventDevices: {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly stationNumber: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly tokenHash: string;
      readonly pairedByStaffId: string;
      readonly hardwareId: string;
      readonly hardwarePlatform: string;
    }[] = [];

    for (let i = 0; i < count; i += 1) {
      const slot = params.deviceSlots[i];
      if (!slot) continue;
      const stationNumber = slot.stationNumber || formatStationNumber(i + 1);
      const terminalLabel = count === 1 ? prefix : `${prefix} #${i + 1}`;

      issued.push({
        deviceId: slot.deviceId,
        deviceCode: slot.deviceCode,
        stationNumber,
        terminalLabel,
        terminalMode: this.state.terminalMode,
      });
      eventDevices.push({
        deviceId: slot.deviceId,
        deviceCode: slot.deviceCode,
        stationNumber,
        terminalLabel,
        terminalMode: this.state.terminalMode,
        tokenHash: slot.tokenHash,
        pairedByStaffId: this.state.requestedByStaffId,
        hardwareId: `provisioned-${slot.deviceId}`,
        hardwarePlatform: 'PROVISIONED',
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
