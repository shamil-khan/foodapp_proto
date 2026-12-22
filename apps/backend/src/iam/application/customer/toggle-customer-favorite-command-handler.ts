import { CustomerFavoriteTable, sqlSelect } from '@foodapp/db';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import { CustomerPreferencesAggregate } from '@/iam/domain/customer-preferences-aggregate';

export interface ToggleCustomerFavoriteInput {
  readonly targetType: 'BRAND' | 'BRANCH' | 'DISH';
  readonly targetId: string;
  readonly titleSnapshot: string;
  readonly subtitleSnapshot?: string | null;
  readonly imageUrlSnapshot?: string | null;
  readonly brandHandle?: string | null;
  readonly branchId?: string | null;
  readonly cityKey?: string | null;
  readonly branchKey?: string | null;
}

export interface ToggleCustomerFavoriteResult {
  readonly favorited: boolean;
}

export interface ToggleCustomerFavoriteCommand
  extends Command<ToggleCustomerFavoriteResult>,
    ToggleCustomerFavoriteInput {}

// Rehydrate -> CustomerPreferencesAggregate.toggleFavorite -> CustomerFavoriteToggled -> DomainEventCommitter
export class ToggleCustomerFavoriteCommandHandler
  implements CommandHandler<ToggleCustomerFavoriteCommand, ToggleCustomerFavoriteResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    readRepo: ReadRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: ToggleCustomerFavoriteCommand): Promise<Result<ToggleCustomerFavoriteResult>> {
    // Reject non-customer sessions before toggling bookmarks
    const actorCheck = this.authz.assertCustomerActor();
    if (!actorCheck.ok) return actorCheck;

    const userId = this.request.actorId;
    // Rehydrate existing event stream so aggregate version continues monotonically
    const agg =
      (await this.rehydrator.rehydrate(userId, CustomerPreferencesAggregate.empty)) ??
      CustomerPreferencesAggregate.empty(userId);

    // Interactive toggle removes existing bookmark if already favorited
    const toggleRes = agg.toggleFavorite(
      {
        targetType: cmd.targetType,
        targetId: cmd.targetId,
        titleSnapshot: cmd.titleSnapshot,
        subtitleSnapshot: cmd.subtitleSnapshot,
        imageUrlSnapshot: cmd.imageUrlSnapshot,
        brandHandle: cmd.brandHandle,
        branchId: cmd.branchId,
        cityKey: cmd.cityKey,
        branchKey: cmd.branchKey,
        removeIfExists: true,
      },
      {
        requestId: this.request.requestId,
        actorId: userId,
      },
    );
    if (!toggleRes.ok) return toggleRes;

    // Commit CustomerFavoriteToggled event & run CustomerFavoriteToggledEventHandler projection
    await this.committer.commit(agg);

    // Read post-commit favorite presence from CustomerFavoriteTable
    const fCols = CustomerFavoriteTable.cols;
    const isFavorited = await this.readRepo.exists(
      sqlSelect(CustomerFavoriteTable)
        .select([
          fCols.id,
        ])
        .whereEq(fCols.userId, userId)
        .whereEq(fCols.targetType, cmd.targetType)
        .whereEq(fCols.targetId, cmd.targetId)
        .activeOnly()
        .compile(),
    );

    return ok({
      favorited: isFavorited,
    });
  }
}
