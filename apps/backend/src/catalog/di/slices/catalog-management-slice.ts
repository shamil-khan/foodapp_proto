import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type CreateMenuCategoryCommand,
  CreateMenuCategoryCommandHandler,
  type CreateMenuCategoryResultDto,
} from '@/catalog/application/categories/create-menu-category-command-handler';
import {
  type DeleteMenuCategoryCommand,
  DeleteMenuCategoryCommandHandler,
} from '@/catalog/application/categories/delete-menu-category-command-handler';
import {
  type BrandCategoryDto,
  type ListBrandCategoriesQuery,
  ListBrandCategoriesQueryHandler,
} from '@/catalog/application/categories/list-brand-categories-query-handler';
import {
  type UpdateMenuCategoryCommand,
  UpdateMenuCategoryCommandHandler,
} from '@/catalog/application/categories/update-menu-category-command-handler';
import { CategoryDeletedEventHandler } from '@/catalog/application/events/category-deleted-event-handler';
import { CategoryUpsertedEventHandler } from '@/catalog/application/events/category-upserted-event-handler';
import { ItemModifiersReplacedEventHandler } from '@/catalog/application/events/item-modifiers-replaced-event-handler';
import { MenuItemDeletedEventHandler } from '@/catalog/application/events/menu-item-deleted-event-handler';
import { MenuItemUpsertedEventHandler } from '@/catalog/application/events/menu-item-upserted-event-handler';
import {
  type CreateMenuItemCommand,
  CreateMenuItemCommandHandler,
  type CreateMenuItemResultDto,
} from '@/catalog/application/items/create-menu-item-command-handler';
import {
  type DeleteMenuItemCommand,
  DeleteMenuItemCommandHandler,
} from '@/catalog/application/items/delete-menu-item-command-handler';
import {
  type GetPosBranchCatalogQuery,
  GetPosBranchCatalogQueryHandler,
  type PosBranchCatalogDto,
} from '@/catalog/application/items/get-pos-branch-catalog-query-handler';
import {
  type UpdateMenuItemCommand,
  UpdateMenuItemCommandHandler,
} from '@/catalog/application/items/update-menu-item-command-handler';
import {
  type UpdateMenuItemPriceCommand,
  UpdateMenuItemPriceCommandHandler,
} from '@/catalog/application/items/update-menu-item-price-command-handler';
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
  CategoryDeletedPayload,
  CategoryUpsertedPayload,
  ItemModifiersReplacedPayload,
  MenuItemDeletedPayload,
  MenuItemUpsertedPayload,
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
    CreateMenuCategory: CommandSpec<CreateMenuCategoryCommand, Result<CreateMenuCategoryResultDto>>;
    UpdateMenuCategory: CommandSpec<UpdateMenuCategoryCommand, Result<void>>;
    DeleteMenuCategory: CommandSpec<DeleteMenuCategoryCommand, Result<void>>;
    CreateMenuItem: CommandSpec<CreateMenuItemCommand, Result<CreateMenuItemResultDto>>;
    UpdateMenuItem: CommandSpec<UpdateMenuItemCommand, Result<void>>;
    DeleteMenuItem: CommandSpec<DeleteMenuItemCommand, Result<void>>;
    UpsertItemModifiers: CommandSpec<
      UpsertItemModifiersCommand,
      Result<UpsertItemModifiersResultDto>
    >;
    UpdateMenuItemPrice: CommandSpec<UpdateMenuItemPriceCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListBrandCategories: QuerySpec<ListBrandCategoriesQuery, BrandCategoryDto[]>;
    GetPosBranchCatalog: QuerySpec<GetPosBranchCatalogQuery, PosBranchCatalogDto>;
  }
}

export const CATALOG_MANAGEMENT_TOKENS = {
  CATEGORY_UPSERTED_EVENT_HANDLER: 'categoryUpsertedEventHandler',
  CATEGORY_DELETED_EVENT_HANDLER: 'categoryDeletedEventHandler',
  MENU_ITEM_UPSERTED_EVENT_HANDLER: 'menuItemUpsertedEventHandler',
  MENU_ITEM_DELETED_EVENT_HANDLER: 'menuItemDeletedEventHandler',
  ITEM_MODIFIERS_REPLACED_EVENT_HANDLER: 'itemModifiersReplacedEventHandler',
  LIST_BRAND_CATEGORIES_HANDLER: 'listBrandCategoriesQueryHandler',
  GET_POS_BRANCH_CATALOG_HANDLER: 'getPosBranchCatalogQueryHandler',
  CREATE_MENU_CATEGORY_HANDLER: 'createMenuCategoryCommandHandler',
  UPDATE_MENU_CATEGORY_HANDLER: 'updateMenuCategoryCommandHandler',
  DELETE_MENU_CATEGORY_HANDLER: 'deleteMenuCategoryCommandHandler',
  CREATE_MENU_ITEM_HANDLER: 'createMenuItemCommandHandler',
  UPDATE_MENU_ITEM_HANDLER: 'updateMenuItemCommandHandler',
  DELETE_MENU_ITEM_HANDLER: 'deleteMenuItemCommandHandler',
  UPSERT_ITEM_MODIFIERS_HANDLER: 'upsertItemModifiersCommandHandler',
  UPDATE_ITEM_PRICE_HANDLER: 'updateMenuItemPriceCommandHandler',
  POS_CONTROLLER: 'posCatalogController',
} as const;

export type CatalogManagementProvides = {
  categoryUpsertedEventHandler: Spec<CategoryUpsertedEventHandler, 'singleton'>;
  categoryDeletedEventHandler: Spec<CategoryDeletedEventHandler, 'singleton'>;
  menuItemUpsertedEventHandler: Spec<MenuItemUpsertedEventHandler, 'singleton'>;
  menuItemDeletedEventHandler: Spec<MenuItemDeletedEventHandler, 'singleton'>;
  itemModifiersReplacedEventHandler: Spec<ItemModifiersReplacedEventHandler, 'singleton'>;
  listBrandCategoriesQueryHandler: Spec<ListBrandCategoriesQueryHandler, 'singleton'>;
  getPosBranchCatalogQueryHandler: WithRequirements<
    Spec<GetPosBranchCatalogQueryHandler, 'scoped'>,
    'request'
  >;
  createMenuCategoryCommandHandler: WithRequirements<
    Spec<CreateMenuCategoryCommandHandler, 'scoped'>,
    'request'
  >;
  updateMenuCategoryCommandHandler: WithRequirements<
    Spec<UpdateMenuCategoryCommandHandler, 'scoped'>,
    'request'
  >;
  deleteMenuCategoryCommandHandler: WithRequirements<
    Spec<DeleteMenuCategoryCommandHandler, 'scoped'>,
    'request'
  >;
  createMenuItemCommandHandler: WithRequirements<
    Spec<CreateMenuItemCommandHandler, 'scoped'>,
    'request'
  >;
  updateMenuItemCommandHandler: WithRequirements<
    Spec<UpdateMenuItemCommandHandler, 'scoped'>,
    'request'
  >;
  deleteMenuItemCommandHandler: WithRequirements<
    Spec<DeleteMenuItemCommandHandler, 'scoped'>,
    'request'
  >;
  upsertItemModifiersCommandHandler: WithRequirements<
    Spec<UpsertItemModifiersCommandHandler, 'scoped'>,
    'request'
  >;
  updateMenuItemPriceCommandHandler: WithRequirements<
    Spec<UpdateMenuItemPriceCommandHandler, 'scoped'>,
    'request'
  >;
  posCatalogController: WithRequirements<Spec<PosCatalogController, 'scoped'>, 'log' | 'request'>;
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
      CATALOG_MANAGEMENT_TOKENS.MENU_ITEM_UPSERTED_EVENT_HANDLER,
      MenuItemUpsertedEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.MENU_ITEM_DELETED_EVENT_HANDLER,
      MenuItemDeletedEventHandler,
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
      ],
      'singleton',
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
      CATALOG_MANAGEMENT_TOKENS.CREATE_MENU_CATEGORY_HANDLER,
      CreateMenuCategoryCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.UPDATE_MENU_CATEGORY_HANDLER,
      UpdateMenuCategoryCommandHandler,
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
      CATALOG_MANAGEMENT_TOKENS.DELETE_MENU_CATEGORY_HANDLER,
      DeleteMenuCategoryCommandHandler,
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
      CATALOG_MANAGEMENT_TOKENS.CREATE_MENU_ITEM_HANDLER,
      CreateMenuItemCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        CATALOG_DISCOVERY_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      CATALOG_MANAGEMENT_TOKENS.UPDATE_MENU_ITEM_HANDLER,
      UpdateMenuItemCommandHandler,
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
      CATALOG_MANAGEMENT_TOKENS.DELETE_MENU_ITEM_HANDLER,
      DeleteMenuItemCommandHandler,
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
      CATALOG_MANAGEMENT_TOKENS.UPDATE_ITEM_PRICE_HANDLER,
      UpdateMenuItemPriceCommandHandler,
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
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires category and menu item/modifier commands onto CommandBus
export function registerCatalogManagementCommands(
  c: ContextResolver<InferContextResolved<CatalogManagementProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'CreateMenuCategory',
    c.get(CATALOG_MANAGEMENT_TOKENS.CREATE_MENU_CATEGORY_HANDLER),
  );
  commandBus.register(
    'UpdateMenuCategory',
    c.get(CATALOG_MANAGEMENT_TOKENS.UPDATE_MENU_CATEGORY_HANDLER),
  );
  commandBus.register(
    'DeleteMenuCategory',
    c.get(CATALOG_MANAGEMENT_TOKENS.DELETE_MENU_CATEGORY_HANDLER),
  );
  commandBus.register('CreateMenuItem', c.get(CATALOG_MANAGEMENT_TOKENS.CREATE_MENU_ITEM_HANDLER));
  commandBus.register('UpdateMenuItem', c.get(CATALOG_MANAGEMENT_TOKENS.UPDATE_MENU_ITEM_HANDLER));
  commandBus.register('DeleteMenuItem', c.get(CATALOG_MANAGEMENT_TOKENS.DELETE_MENU_ITEM_HANDLER));
  commandBus.register(
    'UpsertItemModifiers',
    c.get(CATALOG_MANAGEMENT_TOKENS.UPSERT_ITEM_MODIFIERS_HANDLER),
  );
  commandBus.register(
    'UpdateMenuItemPrice',
    c.get(CATALOG_MANAGEMENT_TOKENS.UPDATE_ITEM_PRICE_HANDLER),
    {
      requiredPermission: 'catalog:price:update',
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
  );
  queryBus.register(
    'GetPosBranchCatalog',
    c.get(CATALOG_MANAGEMENT_TOKENS.GET_POS_BRANCH_CATALOG_HANDLER),
  );
}

// Subscribes category, item, and modifier read-model EventHandlers onto EventBus
export function registerCatalogManagementSubscribers(
  scope: ContextResolver<InferContextResolved<CatalogManagementProvides>>,
  bus: InMemoryEventBus,
): void {
  const categoryUpserted = scope.get(CATALOG_MANAGEMENT_TOKENS.CATEGORY_UPSERTED_EVENT_HANDLER);
  const categoryDeleted = scope.get(CATALOG_MANAGEMENT_TOKENS.CATEGORY_DELETED_EVENT_HANDLER);
  const itemUpserted = scope.get(CATALOG_MANAGEMENT_TOKENS.MENU_ITEM_UPSERTED_EVENT_HANDLER);
  const itemDeleted = scope.get(CATALOG_MANAGEMENT_TOKENS.MENU_ITEM_DELETED_EVENT_HANDLER);
  const modifiersReplaced = scope.get(
    CATALOG_MANAGEMENT_TOKENS.ITEM_MODIFIERS_REPLACED_EVENT_HANDLER,
  );
  bus.subscribe('CategoryUpserted', (event) =>
    categoryUpserted.execute(event as DomainEvent<CategoryUpsertedPayload>),
  );
  bus.subscribe('CategoryDeleted', (event) =>
    categoryDeleted.execute(event as DomainEvent<CategoryDeletedPayload>),
  );
  bus.subscribe('MenuItemUpserted', (event) =>
    itemUpserted.execute(event as DomainEvent<MenuItemUpsertedPayload>),
  );
  bus.subscribe('MenuItemDeleted', (event) =>
    itemDeleted.execute(event as DomainEvent<MenuItemDeletedPayload>),
  );
  bus.subscribe('ItemModifiersReplaced', (event) =>
    modifiersReplaced.execute(event as DomainEvent<ItemModifiersReplacedPayload>),
  );
}
