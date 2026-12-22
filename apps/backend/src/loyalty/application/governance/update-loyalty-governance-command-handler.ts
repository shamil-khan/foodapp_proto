import * as crypto from 'node:crypto';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { LoyaltyIssuerScope, LoyaltyProgramStatus } from '@/loyalty/domain/loyalty-events';
import { LoyaltyProgramAggregate } from '@/loyalty/domain/loyalty-program-aggregate';
import type { LoyaltyLookupAdapter } from '@/loyalty/infrastructure/loyalty-lookup-adapter';

export interface UpdateLoyaltyGovernanceCommand extends Command<void> {
  readonly issuerScope: LoyaltyIssuerScope;
  readonly brandId?: string | null;
  readonly status: LoyaltyProgramStatus;
  readonly freezeExpiry?: boolean;
  readonly statusReason: string;
}

// Rehydrates or initializes LoyaltyProgramAggregate, updates governance status, and commits events
export class UpdateLoyaltyGovernanceCommandHandler
  implements CommandHandler<UpdateLoyaltyGovernanceCommand, void>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: LoyaltyLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: LoyaltyLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateLoyaltyGovernanceCommand): Promise<Result<void>> {
    // Platform-wide governance requires PLATFORM_ADMIN
    if (cmd.issuerScope === 'PLATFORM' && !this.authz.isPlatformAdmin()) {
      return err(
        new DomainError('FORBIDDEN', 'Platform admin required for platform loyalty freeze.', 403),
      );
    }

    // Merchant-scoped governance requires brand membership or elevated JIT support ticket
    let targetBrandId: string | null = null;
    if (cmd.issuerScope === 'MERCHANT') {
      if (!cmd.brandId) {
        return err(new DomainError('MISSING_TENANT', 'brandId is required.', 400));
      }
      const access = this.authz.assertBrandAccess(
        cmd.brandId,
        'pricing:policy:manage',
        'platform:support:loyalty-governance',
      );
      if (!access.ok) return access;
      targetBrandId = cmd.brandId;
    }

    const policy = await this.lookup.getProgramPolicy(cmd.issuerScope, targetBrandId);
    const aggId = policy.id === 'default-policy' ? crypto.randomUUID() : policy.id;

    let program = await this.rehydrator.rehydrate(aggId, LoyaltyProgramAggregate.empty);
    if (!program) {
      const initRes = LoyaltyProgramAggregate.initialize(aggId, {
        issuerScope: cmd.issuerScope,
        brandId: targetBrandId,
        status: policy.status,
        freezeExpiry: policy.freezeExpiry,
      });
      if (!initRes.ok) return initRes;
      program = initRes.value;
    }

    const updateRes = program.updateGovernance(
      {
        status: cmd.status,
        freezeExpiry: cmd.freezeExpiry,
        statusReason: cmd.statusReason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: targetBrandId ?? undefined,
      },
    );
    if (!updateRes.ok) return updateRes;

    await this.committer.commit(program);
    return ok(undefined);
  }
}
