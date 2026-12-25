import * as crypto from 'node:crypto';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { TerminalMode } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import { formatStationNumber } from '@/iam/domain/device-pairing';
import { DeviceProvisioningAggregate } from '@/iam/domain/pos-device-aggregate';

export interface ProvisionedTerminalCredentialDto {
  readonly deviceId: string;
  readonly deviceCode: string;
  readonly stationNumber: string;
  readonly rawDeviceToken: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
}

export interface FulfillDeviceProvisioningResult {
  readonly requestId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly devices: readonly ProvisionedTerminalCredentialDto[];
}

export interface FulfillDeviceProvisioningRequestCommand
  extends Command<FulfillDeviceProvisioningResult> {
  readonly provisioningRequestId: string;
  readonly labelPrefix?: string;
}

// Rehydrate -> DeviceProvisioningAggregate.fulfill -> DeviceProvisioningFulfilled -> DomainEventCommitter
export class FulfillDeviceProvisioningRequestCommandHandler
  implements
    CommandHandler<FulfillDeviceProvisioningRequestCommand, FulfillDeviceProvisioningResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly crypto: CredentialCrypto;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    cryptoService: CredentialCrypto,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.crypto = cryptoService;
    this.authz = authz;
    this.request = request;
  }

  async execute(
    cmd: FulfillDeviceProvisioningRequestCommand,
  ): Promise<Result<FulfillDeviceProvisioningResult>> {
    const permCheck = this.authz.assertPermission('platform:devices:provision');
    if (!permCheck.ok) return permCheck;

    // Load v0 baseline for seeded/projected provisioning requests and replay PgEventStore events
    const baseline = await this.directory.loadProvisioningRequestBaseline(
      cmd.provisioningRequestId,
    );
    const aggregate = await this.rehydrator.rehydrate(
      cmd.provisioningRequestId,
      DeviceProvisioningAggregate.empty,
      baseline,
    );
    if (!aggregate) {
      return err(
        new DomainError('PROVISIONING_REQUEST_NOT_FOUND', 'Provisioning request not found.', 404),
      );
    }

    const snap = aggregate.snapshot;
    if (snap.status !== 'REQUESTED') {
      return err(
        new DomainError(
          'INVALID_PROVISIONING_STATUS',
          `Cannot fulfill provisioning request in status ${snap.status}.`,
          409,
        ),
      );
    }

    const brand = await this.directory.findBrandById(snap.brandId);
    const branch = await this.directory.findBranchById(snap.branchId);
    if (!brand || !branch) {
      return err(new DomainError('TENANT_NOT_FOUND', 'Brand or branch not found.', 404));
    }

    const count = Math.max(1, Math.min(25, snap.quantity));
    const takenStations = new Set(
      await this.directory.listActiveStationNumbers(snap.brandId, snap.branchId),
    );
    const deviceSlots: {
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly stationNumber: string;
      readonly tokenHash: string;
    }[] = [];
    const rawTokenByDeviceId = new Map<string, string>();
    let cursor = 1;
    for (let i = 0; i < count; i += 1) {
      const deviceId = crypto.randomUUID();
      while (cursor <= 9999 && takenStations.has(formatStationNumber(cursor))) {
        cursor += 1;
      }
      const nextStation = formatStationNumber(Math.min(9999, cursor));
      takenStations.add(nextStation);

      const rawDeviceToken = this.crypto.generateDeviceSecretToken();
      rawTokenByDeviceId.set(deviceId, rawDeviceToken);
      deviceSlots.push({
        deviceId,
        deviceCode: this.crypto.generateDeviceCode(),
        stationNumber: nextStation,
        tokenHash: this.crypto.hashDeviceSecretToken(rawDeviceToken),
      });
    }

    const fulfillRes = aggregate.fulfill(
      {
        branchName: branch.name,
        labelPrefix: cmd.labelPrefix,
        deviceSlots,
        fulfilledByPlatformUserId: this.request.actorId,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: snap.brandId,
      },
    );
    if (!fulfillRes.ok) return fulfillRes;

    // Commit DeviceProvisioningFulfilled event & notify DeviceProvisioningFulfilledEventHandler
    await this.committer.commit(aggregate);

    return ok({
      requestId: aggregate.id,
      brandHandle: brand.handle,
      branchId: branch.id,
      branchName: branch.name,
      devices: fulfillRes.value.map((dev) => ({
        deviceId: dev.deviceId,
        deviceCode: dev.deviceCode,
        stationNumber: dev.stationNumber,
        rawDeviceToken: rawTokenByDeviceId.get(dev.deviceId) ?? '',
        terminalLabel: dev.terminalLabel,
        terminalMode: dev.terminalMode,
      })),
    });
  }
}
