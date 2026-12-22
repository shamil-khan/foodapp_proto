import * as crypto from 'node:crypto';
import { ProcessedEventTable, sqlDelete, sqlInsert, type UnitOfWork } from '@foodapp/db';
import type { CommandHandler } from '@/core/application/cqrs';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import { formatMoney } from '@/core/domain/money';
import { AppLogger } from '@/logger';
import type {
  HeldPointsQuoteDto,
  HoldCheckoutPointsCommand,
} from '@/loyalty/application/wallet/hold-checkout-points-command-handler';
import type {
  LoyaltyHoldConfirmedPayload,
  LoyaltyHoldFailedPayload,
  LoyaltyIssuerScope,
} from '@/loyalty/domain/loyalty-events';

export interface LoyaltyHoldRequestedPayload {
  readonly orderId: string;
  readonly userId: string;
  readonly brandId: string;
  readonly issuerScope: LoyaltyIssuerScope;
  readonly pointsToHold: number;
  readonly allowLoyaltyRedeem: boolean;
}

// Thin event subscriber claiming ProcessedEvent, invoking HoldCheckoutPoints handler, and publishing hold outcome
// TODO(loyalty-arch): Revisit EventHandler -> CommandHandler boundary (e.g., direct inbound ports from Orders/Billing sagas, enriched LoyaltyProgramAggregate/LoyaltyWalletAggregate, and append-only LoyaltyLedgerTable projectors)
export class LoyaltyHoldRequestedEventHandler implements EventHandler<LoyaltyHoldRequestedPayload> {
  public static readonly CONSUMER_NAME = 'LoyaltyHoldRequestedEventHandler';
  private readonly log = new AppLogger('loyalty-hold');
  private readonly uow: UnitOfWork;
  private readonly holdHandler: CommandHandler<HoldCheckoutPointsCommand, HeldPointsQuoteDto>;
  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    holdHandler: CommandHandler<HoldCheckoutPointsCommand, HeldPointsQuoteDto>,
    eventBus: EventBus,
  ) {
    this.uow = uow;
    this.holdHandler = holdHandler;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<LoyaltyHoldRequestedPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      LoyaltyHoldRequestedEventHandler.CONSUMER_NAME,
    );

    const claimed = await this.uow.transaction(async (tx) => {
      const row = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: LoyaltyHoldRequestedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      return Boolean(row);
    });
    if (!claimed) return;

    try {
      const outcome = await this.holdHandler.execute({
        userId: p.userId,
        brandId: p.brandId,
        orderId: p.orderId,
        issuerScope: p.issuerScope,
        pointsToHold: p.pointsToHold,
        allowLoyaltyRedeem: p.allowLoyaltyRedeem,
        actorId: event.metadata.actorId,
      });

      if (!outcome.ok) {
        await this.eventBus.publish([
          {
            eventId: crypto.randomUUID(),
            aggregateId: p.orderId,
            aggregateType: 'LoyaltyWalletAggregate',
            eventType: 'LoyaltyHoldFailed',
            version: 1,
            occurredAt: new Date(),
            payload: {
              orderId: p.orderId,
              userId: p.userId,
              code: outcome.error.code,
              reason: outcome.error.message,
            } satisfies LoyaltyHoldFailedPayload,
            metadata: event.metadata,
          },
        ]);
        return;
      }

      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.orderId,
          aggregateType: 'LoyaltyWalletAggregate',
          eventType: 'LoyaltyHoldConfirmed',
          version: 1,
          occurredAt: new Date(),
          payload: {
            orderId: p.orderId,
            userId: p.userId,
            pointsHeld: outcome.value.pointsHeld,
            discount: formatMoney(outcome.value.discount),
            issuerScope: outcome.value.issuerScope,
          } satisfies LoyaltyHoldConfirmedPayload,
          metadata: event.metadata,
        },
      ]);
      this.log.info`Held ${outcome.value.pointsHeld} loyalty points for order ${p.orderId}`;
    } catch (error) {
      await this.uow.execute(
        sqlDelete(ProcessedEventTable).whereEq(pCols.eventId, claimId).compile(),
      );
      throw error;
    }
  }
}
