import * as crypto from 'node:crypto';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { CustomerPreferencesAggregate } from '@/iam/domain/customer-preferences-aggregate';

export interface SyncGuestAddressInput {
  readonly label: string;
  readonly recipientName?: string;
  readonly city: string;
  readonly county?: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly isDefault?: boolean;
}

export interface SyncGuestSearchInput {
  readonly searchType: string;
  readonly queryText: string;
  readonly city?: string | null;
  readonly county?: string | null;
  readonly postcodeSector?: string | null;
  readonly tag?: string | null;
}

export interface SyncGuestFavoriteInput {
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

export interface SyncGuestCustomerDataCommand extends Command {
  readonly addresses?: readonly SyncGuestAddressInput[];
  readonly savedSearches?: readonly SyncGuestSearchInput[];
  readonly favorites?: readonly SyncGuestFavoriteInput[];
}

// Merges guest localStorage addresses, saved searches, and bookmarks into CustomerPreferencesAggregate
export class SyncGuestCustomerDataCommandHandler
  implements CommandHandler<SyncGuestCustomerDataCommand>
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

  async execute(cmd: SyncGuestCustomerDataCommand): Promise<Result<void>> {
    // Reject non-customer sessions before merging guest preferences
    const actorCheck = this.authz.assertCustomerActor();
    if (!actorCheck.ok) return actorCheck;

    const userId = this.request.actorId;
    // Rehydrate existing event stream so aggregate version continues monotonically
    const agg =
      (await this.rehydrator.rehydrate(userId, CustomerPreferencesAggregate.empty)) ??
      CustomerPreferencesAggregate.empty(userId);
    const meta = {
      requestId: this.request.requestId,
      actorId: userId,
    };

    // Deduplicate incoming guest addresses by normalized postcode + street address
    const existingAddresses = await this.directory.findCustomerAddresses(userId);
    let hasDefault = existingAddresses.length > 0;

    for (const addr of (cmd.addresses ?? []).slice(0, 10)) {
      const postcode = addr.postcodeSector.trim().toUpperCase();
      const street = addr.streetAddress.trim();
      const duplicate = existingAddresses.some(
        (e) =>
          e.postcodeSector.trim().toUpperCase() === postcode &&
          e.streetAddress.trim().toLowerCase() === street.toLowerCase(),
      );
      if (duplicate) continue;

      const isDefault = addr.isDefault ?? !hasDefault;
      if (isDefault) hasDefault = true;

      agg.addAddress(
        crypto.randomUUID(),
        {
          label: addr.label || 'Saved Address',
          recipientName: addr.recipientName?.trim() || 'Customer',
          city: addr.city,
          county: addr.county,
          postcodeSector: postcode,
          streetAddress: street,
          isDefault,
        },
        meta,
      );
    }

    // Record up to 15 guest search entries in chronological order
    for (const search of (cmd.savedSearches ?? []).slice(0, 15)) {
      agg.recordSavedSearch(
        {
          searchType: search.searchType,
          queryText: search.queryText,
          city: search.city,
          county: search.county,
          postcodeSector: search.postcodeSector,
          tag: search.tag,
        },
        meta,
      );
    }

    // Idempotent upsert (removeIfExists: false) preserves existing bookmarks during guest merge
    for (const fav of (cmd.favorites ?? []).slice(0, 25)) {
      agg.toggleFavorite(
        {
          targetType: fav.targetType,
          targetId: fav.targetId,
          titleSnapshot: fav.titleSnapshot,
          subtitleSnapshot: fav.subtitleSnapshot,
          imageUrlSnapshot: fav.imageUrlSnapshot,
          brandHandle: fav.brandHandle,
          branchId: fav.branchId,
          cityKey: fav.cityKey,
          branchKey: fav.branchKey,
          removeIfExists: false,
        },
        meta,
      );
    }

    // Commit all raised preference events & trigger post-commit read-model EventHandlers
    await this.committer.commit(agg);
    return ok(undefined);
  }
}
