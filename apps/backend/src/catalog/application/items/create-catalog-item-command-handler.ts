import * as crypto from 'node:crypto';
import type { KdsRoutingTarget } from '@foodapp/db';
import { CatalogItemAggregate } from '@/catalog/domain/catalog-item-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CreateCatalogItemResultDto {
  readonly id: string;
}

export interface CreateCatalogItemCommand extends Command<CreateCatalogItemResultDto> {
  readonly brandId?: string;
  readonly branchId?: string | null;
  readonly categoryId: string;
  readonly name: string;
  readonly description?: string;
  readonly basePrice: number;
  readonly vatRate?: number;
  readonly imageUrl?: string;
  readonly allergenFlags?: readonly string[];
  readonly ingredientTags?: readonly string[];
  readonly kdsTarget?: KdsRoutingTarget;
  readonly isActive?: boolean;
}

// Creates a brand-wide or branch-local menu item aggregate and commits CatalogItemUpserted
export class CreateCatalogItemCommandHandler
  implements CommandHandler<CreateCatalogItemCommand, CreateCatalogItemResultDto>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: CatalogLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: CatalogLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  private async authorizeItemScope(
    brandId: string,
    branchId?: string | null,
  ): Promise<Result<void>> {
    if (!branchId) {
      return this.authz.assertBrandAccess(brandId, 'catalog:item:create');
    }
    const branch = await this.lookup.findBranchContext(branchId);
    if (!branch || branch.brandId !== brandId) {
      return err(
        new DomainError('BRANCH_NOT_FOUND', 'Target branch does not belong to brand.', 404),
      );
    }
    const branchAccess = this.authz.assertBranchAccess(branchId, 'catalog:item:create');
    if (!branchAccess.ok) return branchAccess;
    const policy = await this.lookup.findEffectivePricingPolicy(brandId, branchId);
    if (!policy.allowBranchLocalItems) {
      return err(
        new DomainError(
          'BRANCH_LOCAL_ITEMS_DISABLED',
          'Brand pricing policy forbids branch-local menu items.',
          403,
        ),
      );
    }
    return ok(undefined);
  }

  async execute(cmd: CreateCatalogItemCommand): Promise<Result<CreateCatalogItemResultDto>> {
    const brandId = cmd.brandId ?? this.request.brandId;
    if (!brandId) {
      return err(new DomainError('MISSING_TENANT', 'Active brand tenant context required.', 400));
    }

    const scopeCheck = await this.authorizeItemScope(brandId, cmd.branchId);
    if (!scopeCheck.ok) return scopeCheck;

    const catExists = await this.lookup.categoryExistsInBrand(cmd.categoryId, brandId);
    if (!catExists) {
      return err(
        new DomainError('CATEGORY_NOT_FOUND', 'Target category not found in this brand.', 404),
      );
    }

    const menuItemId = crypto.randomUUID();
    const aggRes = CatalogItemAggregate.create(
      menuItemId,
      {
        brandId,
        categoryId: cmd.categoryId,
        branchId: cmd.branchId ?? null,
        name: cmd.name,
        description: cmd.description ?? null,
        basePrice: cmd.basePrice,
        vatRate: cmd.vatRate,
        imageUrl: cmd.imageUrl ?? null,
        allergenFlags: cmd.allergenFlags,
        ingredientTags: cmd.ingredientTags,
        kdsTarget: cmd.kdsTarget,
        isActive: cmd.isActive,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);
    return ok({
      id: menuItemId,
    });
  }
}
