import type { Container, Spec, WithRequirements } from '@inferdi/inferdi';
import type { CommandBus } from '@/core/application/cqrs';
import type { InMemoryEventBus } from '@/core/application/event-bus';
import type { ContextResolver, InferContextResolved } from '@/core/di/bounded-context';
import { CORE_TOKENS, type CoreWithBusDeps } from '@/core/di/core-tokens';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { Result } from '@/core/domain/result';
import { LoyaltyGovernanceUpdatedEventHandler } from '@/loyalty/application/events/loyalty-governance-updated-event-handler';
import { PointsAuditStatusChangedEventHandler } from '@/loyalty/application/events/points-audit-status-changed-event-handler';
import { PointsRevokedEventHandler } from '@/loyalty/application/events/points-revoked-event-handler';
import {
  type AuditLoyaltyEntryCommand,
  AuditLoyaltyEntryCommandHandler,
} from '@/loyalty/application/governance/audit-loyalty-entry-command-handler';
import {
  type UpdateLoyaltyGovernanceCommand,
  UpdateLoyaltyGovernanceCommandHandler,
} from '@/loyalty/application/governance/update-loyalty-governance-command-handler';
import {
  LOYALTY_WALLET_TOKENS,
  type LoyaltyWalletProvides,
} from '@/loyalty/di/slices/loyalty-wallet-slice';
import type {
  LoyaltyGovernanceUpdatedPayload,
  PointsAuditStatusChangedPayload,
  PointsRevokedPayload,
} from '@/loyalty/domain/loyalty-events';

// Type-safe CQRS command contract declarations for loyalty program governance and compliance audits
declare module '@/core/application/cqrs' {
  interface AppCommandMap {
    UpdateLoyaltyGovernance: CommandSpec<UpdateLoyaltyGovernanceCommand, Result<void>>;
    AuditLoyaltyEntry: CommandSpec<AuditLoyaltyEntryCommand, Result<void>>;
  }
}

const LOYALTY_GOVERNANCE_TOKENS = {
  GOVERNANCE_UPDATED_EVENT_HANDLER: 'loyaltyGovernanceUpdatedEventHandler',
  AUDIT_STATUS_CHANGED_EVENT_HANDLER: 'pointsAuditStatusChangedEventHandler',
  POINTS_REVOKED_EVENT_HANDLER: 'pointsRevokedEventHandler',
  UPDATE_GOVERNANCE_HANDLER: 'updateLoyaltyGovernanceCommandHandler',
  AUDIT_ENTRY_HANDLER: 'auditLoyaltyEntryCommandHandler',
} as const;

export type LoyaltyGovernanceProvides = {
  loyaltyGovernanceUpdatedEventHandler: Spec<LoyaltyGovernanceUpdatedEventHandler, 'singleton'>;
  pointsAuditStatusChangedEventHandler: Spec<PointsAuditStatusChangedEventHandler, 'singleton'>;
  pointsRevokedEventHandler: Spec<PointsRevokedEventHandler, 'singleton'>;
  updateLoyaltyGovernanceCommandHandler: WithRequirements<
    Spec<UpdateLoyaltyGovernanceCommandHandler, 'scoped'>,
    'request'
  >;
  auditLoyaltyEntryCommandHandler: WithRequirements<
    Spec<AuditLoyaltyEntryCommandHandler, 'scoped'>,
    'request'
  >;
};

// Registers loyalty governance & compliance audit EventHandlers and CommandHandlers
export function registerLoyaltyGovernanceBindings(
  container: Container<CoreWithBusDeps & LoyaltyWalletProvides>,
): Container<CoreWithBusDeps & LoyaltyWalletProvides & LoyaltyGovernanceProvides> {
  return container
    .registerClass(
      LOYALTY_GOVERNANCE_TOKENS.GOVERNANCE_UPDATED_EVENT_HANDLER,
      LoyaltyGovernanceUpdatedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_GOVERNANCE_TOKENS.AUDIT_STATUS_CHANGED_EVENT_HANDLER,
      PointsAuditStatusChangedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_GOVERNANCE_TOKENS.POINTS_REVOKED_EVENT_HANDLER,
      PointsRevokedEventHandler,
      [
        CORE_TOKENS.UOW,
      ],
      'singleton',
    )
    .registerClass(
      LOYALTY_GOVERNANCE_TOKENS.UPDATE_GOVERNANCE_HANDLER,
      UpdateLoyaltyGovernanceCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    )
    .registerClass(
      LOYALTY_GOVERNANCE_TOKENS.AUDIT_ENTRY_HANDLER,
      AuditLoyaltyEntryCommandHandler,
      [
        CORE_TOKENS.REHYDRATOR,
        CORE_TOKENS.COMMITTER,
        LOYALTY_WALLET_TOKENS.LOOKUP_ADAPTER,
        CORE_TOKENS.AUTHZ,
        CORE_TOKENS.REQUEST,
      ],
      'scoped',
    );
}

// Wires governance and compliance audit commands onto CommandBus
export function registerLoyaltyGovernanceCommands(
  c: ContextResolver<InferContextResolved<LoyaltyGovernanceProvides>>,
  commandBus: CommandBus,
): void {
  commandBus.register(
    'UpdateLoyaltyGovernance',
    c.get(LOYALTY_GOVERNANCE_TOKENS.UPDATE_GOVERNANCE_HANDLER),
  );
  commandBus.register('AuditLoyaltyEntry', c.get(LOYALTY_GOVERNANCE_TOKENS.AUDIT_ENTRY_HANDLER), {
    requiredPermission: 'platform:loyalty:audit',
  });
}

// Subscribes governance and audit read-model EventHandlers onto EventBus
export function registerLoyaltyGovernanceSubscribers(
  scope: ContextResolver<InferContextResolved<LoyaltyGovernanceProvides>>,
  bus: InMemoryEventBus,
): void {
  const govUpdated = scope.get(LOYALTY_GOVERNANCE_TOKENS.GOVERNANCE_UPDATED_EVENT_HANDLER);
  const auditChanged = scope.get(LOYALTY_GOVERNANCE_TOKENS.AUDIT_STATUS_CHANGED_EVENT_HANDLER);
  const pointsRevoked = scope.get(LOYALTY_GOVERNANCE_TOKENS.POINTS_REVOKED_EVENT_HANDLER);

  bus.subscribe('LoyaltyGovernanceUpdated', (event) =>
    govUpdated.execute(event as DomainEvent<LoyaltyGovernanceUpdatedPayload>),
  );
  bus.subscribe('PointsAuditStatusChanged', (event) =>
    auditChanged.execute(event as DomainEvent<PointsAuditStatusChangedPayload>),
  );
  bus.subscribe('PointsRevoked', (event) =>
    pointsRevoked.execute(event as DomainEvent<PointsRevokedPayload>),
  );
}
