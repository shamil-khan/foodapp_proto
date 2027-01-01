import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type CreateCategoryCommand,
  CreateCategoryCommandHandler,
  type CreateCategoryResultDto,
} from '@/catalog/application/categories/create-category-command-handler';
import {
  type DeleteCategoryCommand,
  DeleteCategoryCommandHandler,
} from '@/catalog/application/categories/delete-category-command-handler';
import {
  type BrandCategoryDto,
  type ListBrandCategoriesQuery,
  ListBrandCategoriesQueryHandler,
} from '@/catalog/application/categories/list-brand-categories-query-handler';
import {
  type UpdateCategoryCommand,
  UpdateCategoryCommandHandler,
} from '@/catalog/application/categories/update-category-command-handler';
import { CatalogItemDeletedEventHandler } from '@/catalog/application/events/catalog-item-deleted-event-handler';
import { CatalogItemUpsertedEventHandler } from '@/catalog/application/events/catalog-item-upserted-event-handler';
import { CategoryDeletedEventHandler } from '@/catalog/application/events/category-deleted-event-handler';
import { CategoryUpsertedEventHandler } from '@/catalog/application/events/category-upserted-event-handler';
import { ItemModifiersReplacedEventHandler } from '@/catalog/application/events/item-modifiers-replaced-event-handler';
import {
  type CreateCatalogItemCommand,
  CreateCatalogItemCommandHandler,
  type CreateCatalogItemResultDto,
} from '@/catalog/application/items/create-catalog-item-command-handler';
import {
  type DeleteCatalogItemCommand,
  DeleteCatalogItemCommandHandler,
} from '@/catalog/application/items/delete-catalog-item-command-handler';
import {
  type GetPosBranchCatalogQuery,
  GetPosBranchCatalogQueryHandler,
  type PosBranchCatalogDto,
} from '@/catalog/application/items/get-pos-branch-catalog-query-handler';
import {
  type UpdateCatalogItemCommand,
  UpdateCatalogItemCommandHandler,
} from '@/catalog/application/items/update-catalog-item-command-handler';
import {
  type UpdateCatalogItemPriceCommand,
  UpdateCatalogItemPriceCommandHandler,
} from '@/catalog/application/items/update-catalog-item-price-command-handler';
import {
  type UpsertItemModifiersCommand,
  UpsertItemModifiersCommandHandler,
  type UpsertItemModifiersResultDto,
} from '@/catalog/application/items/upsert-item-modifiers-command-handler';
import {
  CATALOG_DISCOVERY_TOKENS,
  type CatalogDiscoveryProvides,
} from '@/catalog/di/slices/catalog-discovery-slice';
import type {
  CatalogItemDeletedPayload,
  CatalogItemUpsertedPayload,
  CategoryDeletedPayload,
  CategoryUpsertedPayload,
  ItemModifiersReplacedPayload,
} from '@/catalog/domain/catalog-events';
import { PosCatalogController } from '@/catalog/services/pos-catalog-controller';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

// Type-safe CQRS contract declarations for category CRUD, menu item CRUD, modifiers, and POS catalog read model
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreateCategory: CommandSpec<CreateCategoryCommand, Result<CreateCategoryResultDto>>;
    UpdateCategory: CommandSpec<UpdateCategoryCommand, Result<void>>;
    DeleteCategory: CommandSpec<DeleteCategoryCommand, Result<void>>;
    CreateCatalogItem: CommandSpec<CreateCatalogItemCommand, Result<CreateCatalogItemResultDto>>;
    UpdateCatalogItem: CommandSpec<UpdateCatalogItemCommand, Result<void>>;
    DeleteCatalogItem: CommandSpec<DeleteCatalogItemCommand, Result<void>>;
    UpsertItemModifiers: CommandSpec<
      UpsertItemModifiersCommand,
      Result<UpsertItemModifiersResultDto>
    >;
    UpdateCatalogItemPrice: CommandSpec<UpdateCatalogItemPriceCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListBrandCategories: QuerySpec<ListBrandCategoriesQuery, BrandCategoryDto[]>;
    GetPosBranchCatalog: QuerySpec<GetPosBranchCatalogQuery, PosBranchCatalogDto>;
  }
}

export const CATALOG_MANAGEMENT_TOKENS = {
  CATEGORY_UPSERTED_EVENT_HANDLER: 'categoryUpsertedEventHandler',
  CATEGORY_DELETED_EVENT_HANDLER: 'categoryDeletedEventHandler',
  CATALOG_ITEM_UPSERTED_EVENT_HANDLER: 'catalogItemUpsertedEventHandler',
  CATALOG_ITEM_DELETED_EVENT_HANDLER: 'catalogItemDeletedEventHandler',
  ITEM_MODIFIERS_REPLACED_EVENT_HANDLER: 'itemModifiersReplacedEventHandler',
  LIST_BRAND_CATEGORIES_HANDLER: 'listBrandCategoriesQueryHandler',
  GET_POS_BRANCH_CATALOG_HANDLER: 'getPosBranchCatalogQueryHandler',
  CREATE_CATEGORY_HANDLER: 'createCategoryCommandHandler',
  UPDATE_CATEGORY_HANDLER: 'updateCategoryCommandHandler',
  DELETE_CATEGORY_HANDLER: 'deleteCategoryCommandHandler',
  CREATE_CATALOG_ITEM_HANDLER: 'createCatalogItemCommandHandler',
  UPDATE_CATALOG_ITEM_HANDLER: 'updateCatalogItemCommandHandler',
  DELETE_CATALOG_ITEM_HANDLER: 'deleteCatalogItemCommandHandler',
  UPSERT_ITEM_MODIFIERS_HANDLER: 'upsertItemModifiersCommandHandler',
  UPDATE_CATALOG_ITEM_PRICE_HANDLER: 'updateCatalogItemPriceCommandHandler',
  POS_CONTROLLER: 'posCatalogController',
} as const;

export type CatalogManagementProvides = {
  categoryUpsertedEventHandler: Spec<CategoryUpsertedEventHandler, 'singleton'>;
  categoryDeletedEventHandler: Spec<CategoryDeletedEventHandler, 'singleton'>;
  catalogItemUpsertedEventHandler: Spec<CatalogItemUpsertedEventHandler, 'singleton'>;
  catalogItemDeletedEventHandler: Spec<CatalogItemDeletedEventHandler, 'singleton'>;
  itemModifiersReplacedEventHandler: Spec<ItemModifiersReplacedEventHandler, 'singleton'>;
  listBrandCategoriesQueryHandler: WithRequirements<
    Spec<ListBrandCategoriesQueryHandler, 'scoped'>,
    'request'
  >;
  getPosBranchCatalogQueryHandler: WithRequirements<
    Spec<GetPosBranchCatalogQueryHandler, 'scoped'>,
    'request'
  >;
  createCategoryCommandHandler: WithRequirements<
    Spec<CreateCategoryCommandHandler, 'scoped'>,
    'request'
  >;
  updateCategoryCommandHandler: WithRequirements<
    Spec<UpdateCategoryCommandHandler, 'scoped'>,
    'request'
  >;
  deleteCategoryCommandHandler: WithRequirements<
    Spec<DeleteCategoryCommandHandler, 'scoped'>,
    'request'
  >;
  createCatalogItemCommandHandler: WithRequirements<
    Spec<CreateCatalogItemCommandHandler, 'scoped'>,
    'request'
  >;
  updateCatalogItemCommandHandler: WithRequirements<
    Spec<UpdateCatalogItemCommandHandler, 'scoped'>,
    'request'
  >;
  deleteCatalogItemCommandHandler: WithRequirements<
    Spec<DeleteCatalogItemCommandHandler, 'scoped'>,
    'request'
  >;
  upsertItemModifiersCommandHandler: WithRequirements<
    Spec<UpsertItemModifiersCommandHandler, 'scoped'>,
    'request'
  >;
  updateCatalogItemPriceCommandHandler: WithRequirements<
    Spec<UpdateCatalogItemPriceCommandHandler, 'scoped'>,
    'request'
  >;
  posCatalogController: Spec<PosCatalogController, 'singleton'>;
};

// Registers category/item/modifier EventHandlers, CQRS handlers, and PosCatalogController
export function registerCatalogManagementBindings(
  container: Container<CoreWithBusDeps & CatalogDiscoveryProvides>,
): Container<CoreWithBusDeps & CatalogDiscoveryProvides & CatalogManagementProvides> {
  return container
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.CATEGORY_UPSERTED_EVENT_HANDLER,
      CategoryUpsertedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.CATEGORY_DELETED_EVENT_HANDLER,
      CategoryDeletedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.CATALOG_ITEM_UPSERTED_EVENT_HANDLER,
      CatalogItemUpsertedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.CATALOG_ITEM_DELETED_EVENT_HANDLER,
      CatalogItemDeletedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.ITEM_MODIFIERS_REPLACED_EVENT_HANDLER,
      ItemModifiersReplacedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.LIST_BRAND_CATEGORIES_HANDLER,
      ListBrandCategoriesQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.GET_POS_BRANCH_CATALOG_HANDLER,
      GetPosBranchCatalogQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
        CORE_TOKENS.AUTHZ,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.CREATE_CATEGORY_HANDLER,
      CreateCategoryCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.UPDATE_CATEGORY_HANDLER,
      UpdateCategoryCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.DELETE_CATEGORY_HANDLER,
      DeleteCategoryCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.CREATE_CATALOG_ITEM_HANDLER,
      CreateCatalogItemCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.UPDATE_CATALOG_ITEM_HANDLER,
      UpdateCatalogItemCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.DELETE_CATALOG_ITEM_HANDLER,
      DeleteCatalogItemCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.UPSERT_ITEM_MODIFIERS_HANDLER,
      UpsertItemModifiersCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.UPDATE_CATALOG_ITEM_PRICE_HANDLER,
      UpdateCatalogItemPriceCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.POS_CONTROLLER,
      PosCatalogController,
      [
        CORE_TOKENS.COMMAND_BUS,
        CORE_TOKENS.QUERY_BUS,
      ],
      'singleton',
    );
}

// Wires category and menu item/modifier commands onto CommandBus
export function registerCatalogManagementCommands(
  c: ContextResolver<InferContextResolved<CatalogManagementProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('CreateCategory', c.get(CATALOG_MANAGEMENT_TOKENS.CREATE_CATEGORY_HANDLER), {
    requiredPermission: 'catalog:item:create',
    elevatedPermission: 'platform:support:catalog-override',
  });
  commandBus.register('UpdateCategory', c.get(CATALOG_MANAGEMENT_TOKENS.UPDATE_CATEGORY_HANDLER), {
    requiredPermission: 'catalog:item:update',
    elevatedPermission: 'platform:support:catalog-override',
  });
  commandBus.register('DeleteCategory', c.get(CATALOG_MANAGEMENT_TOKENS.DELETE_CATEGORY_HANDLER), {
    requiredPermission: 'catalog:item:delete',
    elevatedPermission: 'platform:support:catalog-override',
  });
  commandBus.register(
    'CreateCatalogItem',
    c.get(CATALOG_MANAGEMENT_TOKENS.CREATE_CATALOG_ITEM_HANDLER),
    {
      requiredPermission: 'catalog:item:create',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
  commandBus.register(
    'UpdateCatalogItem',
    c.get(CATALOG_MANAGEMENT_TOKENS.UPDATE_CATALOG_ITEM_HANDLER),
    {
      requiredPermission: 'catalog:item:update',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
  commandBus.register(
    'DeleteCatalogItem',
    c.get(CATALOG_MANAGEMENT_TOKENS.DELETE_CATALOG_ITEM_HANDLER),
    {
      requiredPermission: 'catalog:item:delete',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
  commandBus.register(
    'UpsertItemModifiers',
    c.get(CATALOG_MANAGEMENT_TOKENS.UPSERT_ITEM_MODIFIERS_HANDLER),
    {
      requiredPermission: 'catalog:item:update',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
  commandBus.register(
    'UpdateCatalogItemPrice',
    c.get(CATALOG_MANAGEMENT_TOKENS.UPDATE_CATALOG_ITEM_PRICE_HANDLER),
    {
      requiredPermission: 'catalog:price:update',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
}

// Wires POS catalog and brand categories queries onto QueryBus
export function registerCatalogManagementQueries(
  c: ContextResolver<InferContextResolved<CatalogManagementProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register(
    'ListBrandCategories',
    c.get(CATALOG_MANAGEMENT_TOKENS.LIST_BRAND_CATEGORIES_HANDLER),
    {
      requiredPermission: 'catalog:item:read',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
  queryBus.register(
    'GetPosBranchCatalog',
    c.get(CATALOG_MANAGEMENT_TOKENS.GET_POS_BRANCH_CATALOG_HANDLER),
    {
      requiredPermission: 'catalog:item:read',
      elevatedPermission: 'platform:support:catalog-override',
    },
  );
}

// Subscribes category, item, and modifier read-model EventHandlers onto EventBus
export function registerCatalogManagementSubscribers(
  scope: ContextResolver<InferContextResolved<CatalogManagementProvides>>,
  bus: InMemoryEventBus,
): void {
  const categoryUpserted = scope.get(CATALOG_MANAGEMENT_TOKENS.CATEGORY_UPSERTED_EVENT_HANDLER);
  const categoryDeleted = scope.get(CATALOG_MANAGEMENT_TOKENS.CATEGORY_DELETED_EVENT_HANDLER);
  const itemUpserted = scope.get(CATALOG_MANAGEMENT_TOKENS.CATALOG_ITEM_UPSERTED_EVENT_HANDLER);
  const itemDeleted = scope.get(CATALOG_MANAGEMENT_TOKENS.CATALOG_ITEM_DELETED_EVENT_HANDLER);
  const modifiersReplaced = scope.get(
    CATALOG_MANAGEMENT_TOKENS.ITEM_MODIFIERS_REPLACED_EVENT_HANDLER,
  );
  bus.subscribe('CategoryUpserted', (event) =>
    categoryUpserted.execute(event as DomainEvent<CategoryUpsertedPayload>),
  );
  bus.subscribe('CategoryDeleted', (event) =>
    categoryDeleted.execute(event as DomainEvent<CategoryDeletedPayload>),
  );
  bus.subscribe('CatalogItemUpserted', (event) =>
    itemUpserted.execute(event as DomainEvent<CatalogItemUpsertedPayload>),
  );
  bus.subscribe('CatalogItemDeleted', (event) =>
    itemDeleted.execute(event as DomainEvent<CatalogItemDeletedPayload>),
  );
  bus.subscribe('ItemModifiersReplaced', (event) =>
    modifiersReplaced.execute(event as DomainEvent<ItemModifiersReplacedPayload>),
  );
}
