import { AggregateRoot } from '@/core/domain/aggregate-root';
import type { DomainEvent, EventMetadata } from '@/core/domain/domain-event';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type {
  LoyaltyGovernanceUpdatedPayload,
  LoyaltyIssuerScope,
  LoyaltyProgramStatus,
} from '@/loyalty/domain/loyalty-events';

// Internal invariant state for a PLATFORM or MERCHANT loyalty program policy
export interface LoyaltyProgramState {
  issuerScope: LoyaltyIssuerScope;
  brandId: string | null;
  status: LoyaltyProgramStatus;
  freezeExpiry: boolean;
  statusReason: string;
}

const INITIAL_PROGRAM_STATE: LoyaltyProgramState = {
  issuerScope: 'PLATFORM',
  brandId: null,
  status: 'ACTIVE',
  freezeExpiry: false,
  statusReason: '',
};

/**
 * Event-sourced Aggregate Root governing PLATFORM and MERCHANT loyalty program policies.
 * Instantiated by CommandHandlers via static domain factories returning `Result<T>`.
 */
export class LoyaltyProgramAggregate extends AggregateRoot<LoyaltyProgramState> {
  private constructor(
    id: string,
    state: LoyaltyProgramState = structuredClone(INITIAL_PROGRAM_STATE),
  ) {
    super(id, 'LoyaltyProgramAggregate', state);
  }

  // Reconstitutes an empty aggregate shell before replaying mementos and historical events
  public static empty(id: string): LoyaltyProgramAggregate {
    return new LoyaltyProgramAggregate(id);
  }

  // Domain factory for initializing a new or seeded policy aggregate before applying governance changes
  public static initialize(
    id: string,
    params: {
      readonly issuerScope: LoyaltyIssuerScope;
      readonly brandId: string | null;
      readonly status?: LoyaltyProgramStatus;
      readonly freezeExpiry?: boolean;
    },
  ): Result<LoyaltyProgramAggregate> {
    if (params.issuerScope === 'MERCHANT' && !params.brandId) {
      return err(
        new DomainError('MISSING_TENANT', 'Merchant loyalty program requires a brandId.', 400),
      );
    }

    return ok(
      new LoyaltyProgramAggregate(id, {
        issuerScope: params.issuerScope,
        brandId: params.brandId,
        status: params.status ?? 'ACTIVE',
        freezeExpiry: params.freezeExpiry ?? false,
        statusReason: '',
      }),
    );
  }

  // Domain command method: validates reason, defaults freezeExpiry on FROZEN, and raises LoyaltyGovernanceUpdated
  public updateGovernance(
    params: {
      readonly status: LoyaltyProgramStatus;
      readonly freezeExpiry?: boolean;
      readonly statusReason: string;
    },
    metadata: EventMetadata,
  ): Result<void> {
    const cleanReason = params.statusReason.trim();
    if (cleanReason.length < 3) {
      return err(
        new DomainError(
          'INVALID_GOVERNANCE_REASON',
          'Governance status reason must be at least 3 characters.',
          400,
        ),
      );
    }

    const freezeExpiry = params.freezeExpiry ?? params.status === 'FROZEN';
    this.raiseEvent<LoyaltyGovernanceUpdatedPayload>(
      'LoyaltyGovernanceUpdated',
      {
        policyId: this.id,
        issuerScope: this.state.issuerScope,
        brandId: this.state.brandId,
        status: params.status,
        freezeExpiry,
        statusReason: cleanReason,
      },
      {
        requestId: metadata.requestId,
        actorId: metadata.actorId,
        brandId: this.state.brandId ?? undefined,
      },
    );

    return ok(undefined);
  }

  // Captures a memento snapshot every 5 versions to keep event replay fast
  public shouldTakeMemento(): boolean {
    return this._version > 0 && this._version % 5 === 0;
  }

  // Deterministic event-sourcing state reducer invoked on new events and historical replay
  protected apply(event: DomainEvent<unknown>): void {
    if (event.eventType === 'LoyaltyGovernanceUpdated') {
      const p = event.payload as LoyaltyGovernanceUpdatedPayload;
      this.state.issuerScope = p.issuerScope;
      this.state.brandId = p.brandId;
      this.state.status = p.status;
      this.state.freezeExpiry = p.freezeExpiry;
      this.state.statusReason = p.statusReason;
    }
  }

  public get snapshot(): Readonly<LoyaltyProgramState> {
    return this.state;
  }
}
