import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import { CustomerPreferencesAggregate } from '@/iam/domain/customer-preferences-aggregate';

export interface SaveCustomerSearchInput {
  readonly searchType: string;
  readonly queryText: string;
  readonly city?: string | null;
  readonly county?: string | null;
  readonly postcodeSector?: string | null;
  readonly tag?: string | null;
}

export interface SaveCustomerSearchCommand extends Command, SaveCustomerSearchInput {}

// Rehydrate -> CustomerPreferencesAggregate.recordSavedSearch -> CustomerSearchSaved -> DomainEventCommitter
export class SaveCustomerSearchCommandHandler implements CommandHandler<SaveCustomerSearchCommand> {
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SaveCustomerSearchCommand): Promise<Result<void>> {
    // Reject non-customer sessions before recording search history
    const actorCheck = this.authz.assertCustomerActor();
    if (!actorCheck.ok) return actorCheck;

    const userId = this.request.actorId;
    // Rehydrate existing event stream so aggregate version continues monotonically
    const agg =
      (await this.rehydrator.rehydrate(userId, CustomerPreferencesAggregate.empty)) ??
      CustomerPreferencesAggregate.empty(userId);

    // Aggregate skips empty/whitespace-only search filters without emitting noise events
    const recordRes = agg.recordSavedSearch(
      {
        searchType: cmd.searchType,
        queryText: cmd.queryText,
        city: cmd.city,
        county: cmd.county,
        postcodeSector: cmd.postcodeSector,
        tag: cmd.tag,
      },
      {
        requestId: this.request.requestId,
        actorId: userId,
      },
    );
    if (!recordRes.ok) return recordRes;

    // Commit CustomerSearchSaved event & notify CustomerSearchSavedEventHandler
    await this.committer.commit(agg);
    return ok(undefined);
  }
}
