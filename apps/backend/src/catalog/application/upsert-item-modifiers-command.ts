import { authorizeMenuItemScope } from '@/catalog/application/catalog-command-helpers';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpsertItemModifierInput {
  readonly id?: string;
  readonly name: string;
  readonly extraPrice: number;
}

export interface UpsertItemModifiersCommand
  extends Command<
    Result<{
      readonly modifiers: readonly {
        readonly id: string;
        readonly name: string;
        readonly extraPrice: number;
      }[];
    }>
  > {
  readonly itemId: string;
  readonly modifiers: readonly UpsertItemModifierInput[];
}

export class UpsertItemModifiersHandler
  implements
    CommandHandler<
      UpsertItemModifiersCommand,
      Result<{
        readonly modifiers: readonly {
          readonly id: string;
          readonly name: string;
          readonly extraPrice: number;
        }[];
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

  async execute(cmd: UpsertItemModifiersCommand): Promise<
    Result<{
      readonly modifiers: readonly {
        readonly id: string;
        readonly name: string;
        readonly extraPrice: number;
      }[];
    }>
  > {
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

    const replaceRes = aggregate.replaceModifiers(cmd.modifiers, {
      requestId: this.request.requestId,
      actorId: this.request.actorId,
      brandId: aggregate.snapshot.brandId,
    });
    if (!replaceRes.ok) return replaceRes;

    await this.catalogRepo.saveMenuItemAggregate({
      aggregate,
      mode: 'REPLACE_MODIFIERS',
      actorId: this.request.actorId,
    });

    const refreshed = await this.catalogRepo.loadMenuItemAggregate(cmd.itemId);
    return ok({
      modifiers: (refreshed?.snapshot.modifiers ?? []).map((m) => ({
        id: m.id ?? '',
        name: m.name,
        extraPrice: m.extraPrice,
      })),
    });
  }
}
