import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import { BrandOnboardingSaga } from '@/brand/application/events/brand-onboarding-saga';
import { BrandRegisteredEventHandler } from '@/brand/application/events/brand-registered-event-handler';
import {
  type RegisterBrandCommand,
  RegisterBrandCommandHandler,
  type RegisterBrandResult,
} from '@/brand/application/onboarding/register-brand-command-handler';
import type {
  BrandCatalogInitializedPayload,
  BrandOnboardingStepFailedPayload,
  BrandOwnerBootstrappedPayload,
  BrandRegisteredPayload,
} from '@/brand/domain/brand-events';
import { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { CommandBus } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';

declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    RegisterBrand: CommandSpec<RegisterBrandCommand, Result<RegisterBrandResult>>;
  }
}

export const BRAND_ONBOARDING_TOKENS = {
  LOOKUP_ADAPTER: 'brandLookupAdapter',
  ONBOARDING_SAGA: 'brandOnboardingSaga',
  BRAND_REGISTERED_EVENT_HANDLER: 'brandRegisteredEventHandler',
  REGISTER_BRAND_HANDLER: 'registerBrandHandler',
} as const;

export type BrandOnboardingProvides = {
  brandLookupAdapter: Spec<BrandLookupAdapter, 'singleton'>;
  brandOnboardingSaga: Spec<BrandOnboardingSaga, 'singleton'>;
  brandRegisteredEventHandler: Spec<BrandRegisteredEventHandler, 'singleton'>;
  registerBrandHandler: WithRequirements<Spec<RegisterBrandCommandHandler, 'scoped'>, 'request'>;
};

// Registers shared BrandLookupAdapter, onboarding saga, BrandRegistered projector, and RegisterBrand handler
export function registerBrandOnboardingBindings(
  container: Container<CoreWithBusDeps>,
): Container<CoreWithBusDeps & BrandOnboardingProvides> {
  return container
    .registerClass(
      BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
      BrandLookupAdapter,
      [
        CORE_TOKENS.READ_REPO,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_ONBOARDING_TOKENS.ONBOARDING_SAGA,
      BrandOnboardingSaga,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
        CORE_TOKENS.SAGA_REPO,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_ONBOARDING_TOKENS.BRAND_REGISTERED_EVENT_HANDLER,
      BrandRegisteredEventHandler,
      [
        CORE_TOKENS.UOW,
        CORE_TOKENS.EVENT_BUS,
      ],
      'singleton',
    )
    .registerClass(
      BRAND_ONBOARDING_TOKENS.REGISTER_BRAND_HANDLER,
      RegisterBrandCommandHandler,
      [
        CORE_TOKENS.COMMITTER,
        BRAND_ONBOARDING_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

export function registerBrandOnboardingCommands(
  c: ContextResolver<InferContextResolved<BrandOnboardingProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register('RegisterBrand', c.get(BRAND_ONBOARDING_TOKENS.REGISTER_BRAND_HANDLER));
}

export function registerBrandOnboardingSubscribers(
  scope: ContextResolver<InferContextResolved<BrandOnboardingProvides>>,
  bus: EventBus,
): void {
  const onboardingSaga = scope.get(BRAND_ONBOARDING_TOKENS.ONBOARDING_SAGA);
  const brandRegistered = scope.get(BRAND_ONBOARDING_TOKENS.BRAND_REGISTERED_EVENT_HANDLER);

  bus.subscribe('BrandRegistered', async (event) => {
    const typed = event as DomainEvent<BrandRegisteredPayload>;
    await brandRegistered.execute(typed);
    await onboardingSaga.onBrandRegistered(typed);
  });
  bus.subscribe('BrandOwnerBootstrapped', (event) =>
    onboardingSaga.onBrandOwnerBootstrapped(event as DomainEvent<BrandOwnerBootstrappedPayload>),
  );
  bus.subscribe('BrandCatalogInitialized', (event) =>
    onboardingSaga.onBrandCatalogInitialized(event as DomainEvent<BrandCatalogInitializedPayload>),
  );
  bus.subscribe('BrandOnboardingStepFailed', (event) =>
    onboardingSaga.onBrandOnboardingStepFailed(
      event as DomainEvent<BrandOnboardingStepFailedPayload>,
    ),
  );
}
