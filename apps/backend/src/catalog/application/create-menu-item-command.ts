import * as crypto from 'node:crypto';
import type { KdsRoutingTarget } from '@foodapp/db';
import { authorizeMenuItemScope } from '@/catalog/application/catalog-command-helpers';
import { MenuItemAggregate } from '@/catalog/domain/menu-item-aggregate';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CreateMenuItemCommand
  extends Command<
    Result<{
      menuItemId: string;
    }>
  > {
  readonly brandId: string;
  readonly categoryId: string;
  readonly branchId?: string | null;
  readonly name: string;
  readonly description?: string;
  readonly basePrice: number;
  readonly vatRate?: number;
  readonly imageUrl?: string | null;
  readonly allergenFlags?: readonly string[];
  readonly ingredientTags?: readonly string[];
  readonly kdsTarget?: KdsRoutingTarget;
}

export class CreateMenuItemHandler
  implements
    CommandHandler<
      CreateMenuItemCommand,
      Result<{
        menuItemId: string;
      }>
    >
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateMenuItemCommand): Promise<
    Result<{
      menuItemId: string;
    }>
  > {
    const scopeRes = await authorizeMenuItemScope({
      catalogRepo: this.catalogRepo,
      authz: this.authz,
      brandId: cmd.brandId,
      branchId: cmd.branchId ?? null,
    });
    if (!scopeRes.ok) return scopeRes;

    if (cmd.branchId) {
      const targetBranch = await this.catalogRepo.findBranchProjection(cmd.branchId);
      if (targetBranch?.brandId !== cmd.brandId) {
        return err(
          new DomainError('BRANCH_NOT_FOUND', 'Target branch does not belong to brand.', 404),
        );
      }
    }

    const cat = await this.catalogRepo.findCategoryById(cmd.categoryId);
    if (cat?.brandId !== cmd.brandId) {
      return err(new DomainError('CATEGORY_NOT_FOUND', 'Category not found in brand.', 404));
    }

    const menuItemId = crypto.randomUUID();
    const aggRes = MenuItemAggregate.create(menuItemId, cmd, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: cmd.brandId,
    });
    if (!aggRes.ok) return aggRes;

    await this.catalogRepo.saveMenuItemAggregate({
      aggregate: aggRes.value,
      mode: 'CREATE',
      actorId: this.request.actorId,
    });

    return ok({
      menuItemId,
    });
  }
}
