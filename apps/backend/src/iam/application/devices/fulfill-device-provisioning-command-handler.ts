import * as crypto from 'node:crypto';
import type { TerminalMode } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { DeviceProvisioningAggregate } from '@/iam/domain/pos-device-aggregate';
import type { IamLookupAdapter } from '@/iam/infrastructure/iam-lookup-adapter';

export interface ProvisionedTerminalCredentialDto {
  readonly deviceId: string;
  readonly deviceCode: string;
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
  private readonly lookup: IamLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: IamLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(
    cmd: FulfillDeviceProvisioningRequestCommand,
  ): Promise<Result<FulfillDeviceProvisioningResult>> {
    const permCheck = this.authz.assertPermission('platform:devices:provision');
    if (!permCheck.ok) return permCheck;

    // Load v0 baseline for seeded/projected provisioning requests and replay PgEventStore events
    const baseline = await this.lookup.loadProvisioningRequestBaseline(cmd.provisioningRequestId);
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

    const brand = await this.lookup.findBrandById(snap.brandId);
    const branch = await this.lookup.findBranchById(snap.branchId);
    if (!brand || !branch) {
      return err(new DomainError('TENANT_NOT_FOUND', 'Brand or branch not found.', 404));
    }

    const count = Math.max(1, Math.min(25, snap.quantity));
    const deviceIds: string[] = [];
    for (let i = 0; i < count; i += 1) {
      deviceIds.push(crypto.randomUUID());
    }

    const fulfillRes = aggregate.fulfill(
      {
        branchName: branch.name,
        labelPrefix: cmd.labelPrefix,
        deviceIds,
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
      devices: fulfillRes.value,
    });
  }
}
