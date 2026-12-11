import { authorizeMenuItemScope } from '@/catalog/application/catalog-command-helpers';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface DeleteMenuItemCommand extends Command<Result<void>> {
  readonly itemId: string;
}

export class DeleteMenuItemHandler implements CommandHandler<DeleteMenuItemCommand, Result<void>> {
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: DeleteMenuItemCommand): Promise<Result<void>> {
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

    const delRes = aggregate.softDelete({
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!delRes.ok) return delRes;

    await this.catalogRepo.saveMenuItemAggregate({
      aggregate,
      mode: 'DELETE',
      actorId: this.request.actorId,
    });

    return ok(undefined);
  }
}
