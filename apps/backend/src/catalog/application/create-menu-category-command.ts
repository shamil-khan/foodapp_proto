import * as crypto from 'node:crypto';
import { assertBrandCatalogAuthority } from '@/catalog/application/catalog-command-helpers';
import { CategoryAggregate } from '@/catalog/domain/category-aggregate';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { ok, type Result } from '@/core/domain/result';

export interface CreateMenuCategoryCommand
  extends Command<
    Result<{
      categoryId: string;
      name: string;
    }>
  > {
  readonly brandId: string;
  readonly name: string;
  readonly sortWeight?: number;
}

export class CreateMenuCategoryHandler
  implements
    CommandHandler<
      CreateMenuCategoryCommand,
      Result<{
        categoryId: string;
        name: string;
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

  async execute(cmd: CreateMenuCategoryCommand): Promise<
    Result<{
      categoryId: string;
      name: string;
    }>
  > {
    const authCheck = assertBrandCatalogAuthority(this.authz, cmd.brandId);
    if (!authCheck.ok) return authCheck;

    const categoryId = crypto.randomUUID();
    const aggRes = CategoryAggregate.create(categoryId, cmd, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: cmd.brandId,
    });
    if (!aggRes.ok) return aggRes;

    const existing = await this.catalogRepo.findCategoryByName(
      cmd.brandId,
      aggRes.value.snapshot.name,
    );
    if (existing) {
      return ok({
        categoryId: existing.id,
        name: existing.name,
      });
    }

    await this.catalogRepo.saveCategoryAggregate({
      aggregate: aggRes.value,
      mode: 'CREATE',
      actorId: this.request.actorId,
    });

    return ok({
      categoryId,
      name: aggRes.value.snapshot.name,
    });
  }
}
