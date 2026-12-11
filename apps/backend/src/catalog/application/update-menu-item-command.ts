import type { KdsRoutingTarget } from '@foodapp/db';
import { authorizeMenuItemScope } from '@/catalog/application/catalog-command-helpers';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateMenuItemCommand extends Command<Result<void>> {
  readonly itemId: string;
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

export class UpdateMenuItemHandler implements CommandHandler<UpdateMenuItemCommand, Result<void>> {
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateMenuItemCommand): Promise<Result<void>> {
    const aggregate = await this.catalogRepo.loadMenuItemAggregate(cmd.itemId);
    if (!aggregate) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item not found.', 404));
    }

    const scopeRes = await authorizeMenuItemScope({
      catalogRepo: this.catalogRepo,
      authz: this.authz,
      brandId: aggregate.snapshot.brandId,
      branchId: aggregate.snapshot.branchId,
    });
    if (!scopeRes.ok) return scopeRes;

    if (cmd.categoryId) {
      const cat = await this.catalogRepo.findCategoryById(cmd.categoryId);
      if (cat?.brandId !== aggregate.snapshot.brandId) {
        return err(new DomainError('CATEGORY_NOT_FOUND', 'Category not found in brand.', 404));
      }
    }

    const updateRes = aggregate.updateDetails(cmd, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!updateRes.ok) return updateRes;

    const saved = await this.catalogRepo.saveMenuItemAggregate({
      aggregate,
      mode: 'UPDATE',
      actorId: this.request.actorId,
      expectedRowVersion: cmd.expectedRowVersion,
    });
    if (!saved) {
      return err(
        new DomainError(
          'CONCURRENCY_CONFLICT',
          'Menu item was modified by another user or does not exist.',
          409,
        ),
      );
    }

    return ok(undefined);
  }
}
