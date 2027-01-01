import type { KdsRoutingTarget } from '@foodapp/db';
import { CatalogItemAggregate } from '@/catalog/domain/catalog-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateCatalogItemCommand extends Command {
  readonly catalogItemId: string;
  readonly categoryId?: string;
  readonly name?: string;
  readonly description?: string | null;
  readonly basePrice?: number;
  readonly vatRate?: number;
  readonly imageUrl?: string | null;
  readonly allergenFlags?: readonly string[];
  readonly ingredientTags?: readonly string[];
  readonly kdsTarget?: KdsRoutingTarget;
  readonly isActive?: boolean;
  readonly expectedRowVersion?: number;
}

// Rehydrates CatalogItemAggregate with v0 baseline, applies updates, and commits CatalogItemUpserted
export class UpdateCatalogItemCommandHandler implements CommandHandler<UpdateCatalogItemCommand> {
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

  async execute(cmd: UpdateCatalogItemCommand): Promise<Result<void>> {
    const baseline = await this.lookup.findCatalogItemBaseline(cmd.catalogItemId);
    const item = await this.rehydrator.rehydrate(
      cmd.catalogItemId,
      CatalogItemAggregate.empty,
      baseline ?? undefined,
    );
    if (!item || item.snapshot.isDeleted) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const access = item.snapshot.branchId
      ? this.authz.assertBranchAccess(item.snapshot.branchId, 'catalog:item:update')
      : this.authz.assertBrandAccess(item.snapshot.brandId, 'catalog:item:update');
    if (!access.ok) return access;

    if (
      cmd.expectedRowVersion !== undefined &&
      baseline?.rowVersion !== undefined &&
      baseline.rowVersion !== cmd.expectedRowVersion
    ) {
      return err(
        new DomainError(
          'CONCURRENCY_CONFLICT',
          `Menu item version mismatch: expected ${cmd.expectedRowVersion}, actual ${baseline.rowVersion}.`,
          409,
        ),
      );
    }

    if (cmd.categoryId !== undefined) {
      const catExists = await this.lookup.categoryExistsInBrand(
        cmd.categoryId,
        item.snapshot.brandId,
      );
      if (!catExists) {
        return err(
          new DomainError('CATEGORY_NOT_FOUND', 'Target category not found in this brand.', 404),
        );
      }
    }

    const updateRes = item.updateDetails(
      {
        categoryId: cmd.categoryId,
        name: cmd.name,
        description: cmd.description,
        basePrice: cmd.basePrice,
        vatRate: cmd.vatRate,
        imageUrl: cmd.imageUrl,
        allergenFlags: cmd.allergenFlags,
        ingredientTags: cmd.ingredientTags,
        kdsTarget: cmd.kdsTarget,
        isActive: cmd.isActive,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: item.snapshot.brandId,
      },
    );
    if (!updateRes.ok) return updateRes;

    await this.committer.commit(item);
    return ok(undefined);
  }
}
