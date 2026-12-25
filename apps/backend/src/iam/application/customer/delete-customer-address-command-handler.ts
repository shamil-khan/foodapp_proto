import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { CustomerPreferencesAggregate } from '@/iam/domain/customer-preferences-aggregate';

export interface DeleteCustomerAddressCommand extends Command {
  readonly addressId: string;
}

// Rehydrate -> CustomerPreferencesAggregate.removeAddress -> CustomerAddressDeleted -> DomainEventCommitter
export class DeleteCustomerAddressCommandHandler
  implements CommandHandler<DeleteCustomerAddressCommand>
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

  async execute(cmd: DeleteCustomerAddressCommand): Promise<Result<void>> {
    // Reject non-customer sessions before checking address ownership
    const actorCheck = this.authz.assertCustomerActor();
    if (!actorCheck.ok) return actorCheck;

    const userId = this.request.actorId;
    // Enforce tenant/user ownership so customers cannot delete another user's address
    if (!(await this.directory.customerAddressExists(userId, cmd.addressId))) {
      return err(new DomainError('ADDRESS_NOT_FOUND', 'Saved address not found.', 404));
    }

    // Rehydrate existing event stream so aggregate version continues monotonically
    const agg =
      (await this.rehydrator.rehydrate(userId, CustomerPreferencesAggregate.empty)) ??
      CustomerPreferencesAggregate.empty(userId);

    const removeRes = agg.removeAddress(cmd.addressId, {
      requestId: this.request.requestId,
      actorId: userId,
    });
    if (!removeRes.ok) return removeRes;

    // Commit CustomerAddressDeleted event & notify CustomerAddressDeletedEventHandler
    await this.committer.commit(agg);
    return ok(undefined);
  }
}
