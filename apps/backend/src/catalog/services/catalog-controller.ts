import type { Context } from 'hono';
import type { AppEnv, RequestContext } from '@/container';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';

// Thin HTTP controller for public storefront dish discovery & compiled branch menu snapshots
export class CatalogController {
  private readonly commandBus: CommandBus;
  private readonly queryBus: QueryBus;
  private readonly request: RequestContext;

  constructor(commandBus: CommandBus, queryBus: QueryBus, request: RequestContext) {
    this.commandBus = commandBus;
    this.queryBus = queryBus;
    this.request = request;
    void this.commandBus;
    void this.request;
  }

  async discoverDishes(
    c: Context<AppEnv>,
    query: {
      countryCode?: string;
      city?: string;
      county?: string;
      postcode?: string;
      q?: string;
      tag?: string;
      branchId?: string;
      skip?: number;
      take?: number;
    },
  ) {
    const result = await this.queryBus.ask('DiscoverDishes', query);
    return c.json(result, 200);
  }

  async getBranchMenuSnapshot(
    c: Context<AppEnv>,
    params: {
      branchId: string;
    },
    query?: {
      tag?: string;
    },
  ) {
    const snapshot = await this.queryBus.ask('GetBranchMenuSnapshot', {
      branchId: params.branchId,
    });
    if (!snapshot) {
      return c.json(
        {
          code: 'BRANCH_NOT_FOUND',
          error: 'Branch menu not found',
        },
        404,
      );
    }

    const rawTag = query?.tag?.trim().toLowerCase();
    if (!rawTag) {
      return c.json(snapshot, 200);
    }

    const normalizedTag = rawTag.startsWith('#') ? rawTag : `#${rawTag}`;
    const filteredCategories = snapshot.categories
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        sortWeight: cat.sortWeight,
        items: cat.items.filter((item) => item.ingredientTags.includes(normalizedTag)),
      }))
      .filter((cat) => cat.items.length > 0);

    return c.json(
      {
        brandId: snapshot.brandId,
        branchId: snapshot.branchId,
        brandName: snapshot.brandName,
        countryCode: snapshot.countryCode,
        currencyCode: snapshot.currencyCode,
        branchName: snapshot.branchName,
        postcodeSector: snapshot.postcodeSector,
        versionHash: snapshot.versionHash,
        generatedAt: snapshot.generatedAt,
        categories: filteredCategories,
      },
      200,
    );
  }
}
