import { authorizeMenuItemScope } from '@/catalog/application/catalog-command-helpers';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateMenuItemPriceCommand extends Command<Result<void>> {
  readonly branchId: string;
  readonly menuItemId: string;
  readonly newBasePrice: number;
  readonly expectedRowVersion: number;
}

/**
 * Updates a menu item's canonical `basePrice` with optimistic concurrency (`expectedRowVersion`).
 * Enforces both active branch access and brand/branch catalog ownership so a staff member
 * cannot supply their own branchId alongside another brand's menuItemId.
 */
export class UpdateMenuItemPriceHandler
  implements CommandHandler<UpdateMenuItemPriceCommand, Result<void>>
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateMenuItemPriceCommand): Promise<Result<void>> {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'catalog:price:update');
    if (!access.ok) {
      return access;
    }

    const aggregate = await this.catalogRepo.loadMenuItemAggregate(cmd.menuItemId);
    if (!aggregate) {
      return err(new DomainError('ITEM_NOT_FOUND', 'Menu item does not exist.', 404));
    }

    const branch = await this.catalogRepo.findBranchProjection(cmd.branchId);
    if (!branch || branch.brandId !== aggregate.snapshot.brandId) {
      return err(
        new DomainError(
          'TENANT_FORBIDDEN',
          'Target menu item does not belong to the active branch brand.',
          403,
        ),
      );
    }

    const scopeRes = await authorizeMenuItemScope({
      catalogRepo: this.catalogRepo,
      authz: this.authz,
      brandId: aggregate.snapshot.brandId,
      branchId: aggregate.snapshot.branchId,
    });
    if (!scopeRes.ok) {
      return scopeRes;
    }

    const updateRes = aggregate.updateDetails(
      {
        basePrice: cmd.newBasePrice,
        expectedRowVersion: cmd.expectedRowVersion,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: aggregate.snapshot.brandId,
      },
    );
    if (!updateRes.ok) {
      return updateRes;
    }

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
