import {
  BrandPaymentCardTable,
  ProcessedEventTable,
  sqlInsert,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BrandPaymentCardAddedPayload,
  BrandPaymentCardDeletedPayload,
  PrimaryBrandCardSetPayload,
} from '@/billing/domain/billing-events';
import type { EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model projector syncing BrandPaymentCardTable on card lifecycle events
export class BrandPaymentCardProjectedEventHandler
  implements
    EventHandler<
      BrandPaymentCardAddedPayload | PrimaryBrandCardSetPayload | BrandPaymentCardDeletedPayload
    >
{
  public static readonly CONSUMER_NAME = 'BrandPaymentCardProjectedEventHandler';
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(
    event: DomainEvent<
      BrandPaymentCardAddedPayload | PrimaryBrandCardSetPayload | BrandPaymentCardDeletedPayload
    >,
  ): Promise<void> {
    const pCols = ProcessedEventTable.cols;
    const cCols = BrandPaymentCardTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandPaymentCardProjectedEventHandler.CONSUMER_NAME,
    );

    await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandPaymentCardProjectedEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return;

      if (event.eventType === 'BrandPaymentCardAdded') {
        const p = event.payload as BrandPaymentCardAddedPayload;
        if (p.isPrimary) {
          await tx.execute(
            sqlUpdate(BrandPaymentCardTable)
              .set({
                isPrimary: false,
              })
              .withAuditBump(event.metadata.actorId)
              .whereEq(cCols.brandId, p.brandId)
              .whereEq(cCols.isPrimary, true)
              .whereNull(cCols.deletedAt)
              .compile(),
          );
        }
        await tx.execute(
          sqlInsert(BrandPaymentCardTable)
            .values({
              id: p.cardId,
              brandId: p.brandId,
              gatewayCode: p.gatewayCode,
              gatewayCustomerId: p.gatewayCustomerId,
              paymentMethodToken: p.paymentMethodToken,
              cardBrand: p.cardBrand,
              last4: p.last4,
              expiryMonth: p.expiryMonth,
              expiryYear: p.expiryYear,
              holderName: p.holderName,
              billingPostcode: p.billingPostcode,
              billingCountryCode: p.billingCountryCode,
              isPrimary: p.isPrimary,
              status: 'ACTIVE',
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );
      } else if (event.eventType === 'PrimaryBrandCardSet') {
        const p = event.payload as PrimaryBrandCardSetPayload;
        await tx.execute(
          sqlUpdate(BrandPaymentCardTable)
            .set({
              isPrimary: false,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(cCols.brandId, p.brandId)
            .whereEq(cCols.isPrimary, true)
            .whereNull(cCols.deletedAt)
            .compile(),
        );
        await tx.execute(
          sqlUpdate(BrandPaymentCardTable)
            .set({
              isPrimary: true,
            })
            .withAuditBump(event.metadata.actorId)
            .whereEq(cCols.id, p.cardId)
            .compile(),
        );
      } else if (event.eventType === 'BrandPaymentCardDeleted') {
        const p = event.payload as BrandPaymentCardDeletedPayload;
        await tx.execute(sqlSoftDelete(BrandPaymentCardTable, p.cardId, event.metadata.actorId));
      }
    });
  }
}
