import type { ItemModifierEntry, ResolvedItemModifier } from '@/catalog/domain/catalog-events';
import { MenuItemAggregate } from '@/catalog/domain/menu-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpsertItemModifiersResultDto {
  readonly modifiers: readonly ResolvedItemModifier[];
}

export interface UpsertItemModifiersCommand extends Command<UpsertItemModifiersResultDto> {
  readonly menuItemId: string;
  readonly modifiers: readonly ItemModifierEntry[];
}

// Rehydrates MenuItemAggregate with v0 baseline, replaces its modifiers, and commits ItemModifiersReplaced
export class UpsertItemModifiersCommandHandler
  implements CommandHandler<UpsertItemModifiersCommand, UpsertItemModifiersResultDto>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: CatalogLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: CatalogLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpsertItemModifiersCommand): Promise<Result<UpsertItemModifiersResultDto>> {
    const baseline = await this.lookup.findMenuItemBaseline(cmd.menuItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.menuItemId,
      MenuItemAggregate.empty,
      baseline ?? undefined,
    );
    if (!item || item.snapshot.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const access = item.snapshot.branchId
      ? this.authz.assertBranchAccess(item.snapshot.branchId, 'catalog:menu:manage')
      : this.authz.assertBrandAccess(item.snapshot.brandId, 'catalog:menu:manage');
    if (!access.ok) return access;

    const replaceRes = item.replaceModifiers(cmd.modifiers, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: item.snapshot.brandId,
    });
    if (!replaceRes.ok) return replaceRes;

    await this.committer.commit(item);
    return ok({
      modifiers: replaceRes.value,
    });
  }
}
