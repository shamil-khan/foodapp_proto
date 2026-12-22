import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import {
  type CreateBrandByAdminCommand,
  CreateBrandByAdminCommandHandler,
  type CreateBrandByAdminResult,
} from '@/brand/application/branches/create-brand-by-admin-command-handler';
import {
  type AdminBrandSummaryDto,
  type ListAdminBrandsQuery,
  ListAdminBrandsQueryHandler,
} from '@/brand/application/branches/list-admin-brands-query-handler';
import {
  type UpdateBrandStatusByAdminCommand,
  UpdateBrandStatusByAdminCommandHandler,
} from '@/brand/application/branches/update-brand-status-by-admin-command-handler';
import { BrandStatusUpdatedByAdminEventHandler } from '@/brand/application/events/brand-status-updated-by-admin-event-handler';
import {
  BRAND_ONBOARDING_TOKENS,
  type BrandOnboardingProvides,
} from '@/brand/di/slices/brand-onboarding-slice';
import type { BrandStatusUpdatedByAdminPayload } from '@/brand/domain/brand-events';
import type { CommandBus, QueryBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    CreateBrandByAdmin: CommandSpec<CreateBrandByAdminCommand, Result<CreateBrandByAdminResult>>;
    UpdateBrandStatusByAdmin: CommandSpec<UpdateBrandStatusByAdminCommand, Result<void>>;
  }

  interface AppQueryMap {
    ListAdminBrands: QuerySpec<ListAdminBrandsQuery, AdminBrandSummaryDto[]>;
  }
}

const BRAND_ADMIN_TOKENS = {
  BRAND_STATUS_UPDATED_EVENT_HANDLER: 'brandStatusUpdatedByAdminEventHandler',
  LIST_ADMIN_BRANDS_HANDLER: 'listAdminBrandsHandler',
  CREATE_BRAND_BY_ADMIN_HANDLER: 'createBrandByAdminHandler',
  UPDATE_BRAND_STATUS_BY_ADMIN_HANDLER: 'updateBrandStatusByAdminHandler',
} as const;

export type BrandAdminProvides = {
  brandStatusUpdatedByAdminEventHandler: Spec<BrandStatusUpdatedByAdminEventHandler, 'singleton'>;
  listAdminBrandsHandler: Spec<ListAdminBrandsQueryHandler, 'singleton'>;
  createBrandByAdminHandler: WithRequirements<
    Spec<CreateBrandByAdminCommandHandler, 'scoped'>,
    'request'
  >;
  updateBrandStatusByAdminHandler: WithRequirements<
    Spec<UpdateBrandStatusByAdminCommandHandler, 'scoped'>,
    'request'
  >;
};

// Registers PLATFORM_ADMIN brand oversight queries, status event projector, and admin commands
export function registerBrandAdminBindings(
  container: Container<CoreWithBusDeps & BrandOnboardingProvides>,
): Container<CoreWithBusDeps & BrandOnboardingProvides & BrandAdminProvides> {
  return container
    .registerClass(
      BRAND_ADMIN_TOKENS.BRAND_STATUS_UPDATED_EVENT_HANDLER,
      BrandStatusUpdatedByAdminEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_ADMIN_TOKENS.LIST_ADMIN_BRANDS_HANDLER,
      ListAdminBrandsQueryHandler,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_ADMIN_TOKENS.CREATE_BRAND_BY_ADMIN_HANDLER,
      CreateBrandByAdminCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      BRAND_ADMIN_TOKENS.UPDATE_BRAND_STATUS_BY_ADMIN_HANDLER,
      UpdateBrandStatusByAdminCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

export function registerBrandAdminCommands(
  c: ContextResolver<InferContextResolved<BrandAdminProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'CreateBrandByAdmin',
    c.get(BRAND_ADMIN_TOKENS.CREATE_BRAND_BY_ADMIN_HANDLER),
    {
      requiredPermission: 'platform:brands:manage',
    },
  );
  commandBus.register(
    'UpdateBrandStatusByAdmin',
    c.get(BRAND_ADMIN_TOKENS.UPDATE_BRAND_STATUS_BY_ADMIN_HANDLER),
    {
      requiredPermission: 'platform:brands:manage',
    },
  );
}

export function registerBrandAdminQueries(
  c: ContextResolver<InferContextResolved<BrandAdminProvides>>,
  queryBus: QueryBus,
): void {
  queryBus.register('ListAdminBrands', c.get(BRAND_ADMIN_TOKENS.LIST_ADMIN_BRANDS_HANDLER), {
    requiredPermission: 'platform:brands:manage',
  });
}

export function registerBrandAdminSubscribers(
  scope: ContextResolver<InferContextResolved<BrandAdminProvides>>,
  bus: EventBus,
): void {
  const brandStatusUpdated = scope.get(BRAND_ADMIN_TOKENS.BRAND_STATUS_UPDATED_EVENT_HANDLER);
  bus.subscribe('BrandStatusUpdatedByAdmin', (event) =>
    brandStatusUpdated.execute(event as DomainEvent<BrandStatusUpdatedByAdminPayload>),
  );
}
