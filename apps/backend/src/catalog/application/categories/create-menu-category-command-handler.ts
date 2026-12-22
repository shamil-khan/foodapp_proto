import * as crypto from 'node:crypto';
import { CategoryAggregate } from '@/catalog/domain/category-aggregate';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CreateMenuCategoryResultDto {
  readonly id: string;
}

export interface CreateMenuCategoryCommand extends Command<CreateMenuCategoryResultDto> {
  readonly brandId?: string;
  readonly name: string;
  readonly sortWeight?: number;
}

// Creates a brand-level menu category aggregate and commits CategoryUpserted
export class CreateMenuCategoryCommandHandler
  implements CommandHandler<CreateMenuCategoryCommand, CreateMenuCategoryResultDto>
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

  async execute(cmd: CreateMenuCategoryCommand): Promise<Result<CreateMenuCategoryResultDto>> {
    const brandId = cmd.brandId ?? this.request.brandId;
    if (!brandId) {
      return err(new DomainError('MISSING_TENANT', 'Active brand tenant context required.', 400));
    }

    const access = this.authz.assertBrandAccess(brandId, 'catalog:menu:manage');
    if (!access.ok) return access;

    const existing = await this.lookup.findCategoryByName(brandId, cmd.name.trim());
    if (existing) {
      return ok({
        id: existing.id,
      });
    }

    const categoryId = crypto.randomUUID();
    const aggRes = CategoryAggregate.create(
      categoryId,
      {
        brandId,
        name: cmd.name,
        sortWeight: cmd.sortWeight,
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
      id: categoryId,
    });
  }
}
