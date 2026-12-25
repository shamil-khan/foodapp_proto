import * as crypto from 'node:crypto';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { CustomerPreferencesAggregate } from '@/iam/domain/customer-preferences-aggregate';

export interface CreateCustomerAddressResult {
  readonly addressId: string;
}

export interface CreateCustomerAddressCommand extends Command<CreateCustomerAddressResult> {
  readonly label: string;
  readonly recipientName: string;
  readonly city: string;
  readonly county?: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly isDefault?: boolean;
}

// Rehydrate -> CustomerPreferencesAggregate.addAddress -> CustomerAddressSaved -> DomainEventCommitter
export class CreateCustomerAddressCommandHandler
  implements CommandHandler<CreateCustomerAddressCommand, CreateCustomerAddressResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateCustomerAddressCommand): Promise<Result<CreateCustomerAddressResult>> {
    // Enforce customer-only actor isolation
    const actorCheck = this.authz.assertCustomerActor();
    if (!actorCheck.ok) return actorCheck;

    const userId = this.request.actorId;
    const existingAddresses = await this.directory.findCustomerAddresses(userId);
    // Automatically make the first saved address default unless explicitly overridden
    const shouldBeDefault = cmd.isDefault ?? existingAddresses.length === 0;
    const addressId = crypto.randomUUID();

    // Rehydrate existing event stream so aggregate version continues monotonically
    const agg =
      (await this.rehydrator.rehydrate(userId, CustomerPreferencesAggregate.empty)) ??
      CustomerPreferencesAggregate.empty(userId);

    const addRes = agg.addAddress(
      addressId,
      {
        label: cmd.label,
        recipientName: cmd.recipientName,
        city: cmd.city,
        county: cmd.county,
        postcodeSector: cmd.postcodeSector,
        streetAddress: cmd.streetAddress,
        isDefault: shouldBeDefault,
      },
      {
        requestId: this.request.requestId,
        actorId: userId,
      },
    );
    if (!addRes.ok) return addRes;

    // Commit CustomerAddressSaved event & notify CustomerAddressSavedEventHandler
    await this.committer.commit(agg);
    return ok({
      addressId,
    });
  }
}
