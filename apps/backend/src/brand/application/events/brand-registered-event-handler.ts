import {
  BrandBranchTable,
  BrandLayoutTable,
  BrandTable,
  ProcessedEventTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { BrandOnboardedPayload, BrandRegisteredPayload } from '@/brand/domain/brand-events';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

// Idempotent read-model EventHandler projecting BrandRegistered and emitting BrandOnboarded post-commit
export class BrandRegisteredEventHandler implements EventHandler<BrandRegisteredPayload> {
  public static readonly CONSUMER_NAME = 'BrandRegisteredEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BrandRegisteredPayload>): Promise<void> {
    const p = event.payload;
    const actorId = event.metadata.actorId;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, BrandRegisteredEventHandler.CONSUMER_NAME);

    const provisioned = await this.uow.transaction(async (tx) => {
      const claimed = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: claimId,
            consumerName: BrandRegisteredEventHandler.CONSUMER_NAME,
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimed) return false;

      await tx.execute(
        sqlInsert(BrandTable)
          .values({
            id: p.brandId,
            name: p.brandName,
            handle: p.brandHandle,
            brandType: p.brandType,
            legalEntityName: p.legalEntityName,
            companyRegistrationNumber: p.companyRegistrationNumber,
            countryCode: p.countryCode,
            currencyCode: p.currencyCode,
            logoUrl: p.logoUrl,
            description: p.description,
            enableCustomerDiscounts: p.enableCustomerDiscounts,
            isVatRegistered: p.isVatRegistered,
            vatNumber: p.vatNumber,
            billingEmail: p.billingEmail,
            referralPartnerCode: p.referralPartnerCode,
            selectedGatewayCode: p.selectedGatewayCode,
            payoutAccountId: p.payoutAccountId,
            isActiveOverride: true,
            termsAcceptedVersion: p.termsAcceptedVersion,
            termsAcceptedAt: new Date(p.termsAcceptedAt),
            acceptedIp: p.acceptedIp,
            acceptedUserAgent: p.acceptedUserAgent,
            isPayoutHeld: false,
            activeRiskHoldCount: 0,
            recoveryPublicKey: p.recoveryPublicKey,
            recoveryPrivateKeyEncrypted: p.recoveryPrivateKeyEncrypted,
            recoveryKeyVersion: p.recoveryKeyVersion,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );

      await tx.execute(
        sqlInsert(BrandBranchTable)
          .values({
            id: p.branchId,
            brandId: p.brandId,
            name: p.branchName,
            branchKey: p.branchKey,
            city: p.city,
            cityKey: p.cityKey,
            county: p.county,
            servesOnline: p.servesOnline,
            brandType: p.brandType,
            postcodeSector: p.postcodeSector,
            streetAddress: p.streetAddress,
            areaLocality: p.areaLocality,
            latitude: p.latitude,
            longitude: p.longitude,
            contactPersonName: p.contactPersonName,
            contactPersonPhone: p.contactPersonPhone,
            contactPersonEmail: p.contactPersonEmail,
            supportsDineIn: p.supportsDineIn,
            supportsTakeaway: p.supportsTakeaway,
            supportsPlatformDelivery: p.supportsPlatformDelivery,
            dropPointConfig: p.dropPointConfig as unknown as Record<string, unknown>,
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );

      await tx.execute(
        sqlInsert(BrandLayoutTable)
          .values({
            brandId: p.brandId,
            templateId: p.layoutTemplateId,
            primaryColor: '#1E293B',
            createdBy: actorId,
            updatedBy: actorId,
          })
          .compile(),
      );

      return true;
    });

    // Publish BrandOnboarded strictly post-commit so IAM, Catalog & Billing observe durable Brand/Branch rows
    if (provisioned) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'BrandAggregate',
          eventType: 'BrandOnboarded',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            brandName: p.brandName,
            brandHandle: p.brandHandle,
            brandType: p.brandType,
            countryCode: p.countryCode,
            currencyCode: p.currencyCode,
            enableCustomerDiscounts: p.enableCustomerDiscounts,
            referralPartnerCode: p.referralPartnerCode,
            selectedGatewayCode: p.selectedGatewayCode,
            payoutAccountId: p.payoutAccountId,
            planId: p.planId,
            billingCycle: p.billingCycle,
            addonModuleKeys: p.addonModuleKeys,
            paymentMethodToken: p.paymentMethodToken,
            agreementId: p.agreementId,
            termsAcceptedVersion: p.termsAcceptedVersion,
            acceptedIp: p.acceptedIp,
            acceptedUserAgent: p.acceptedUserAgent,
            branchId: p.branchId,
            branchName: p.branchName,
            postcodeSector: p.postcodeSector,
            streetAddress: p.streetAddress,
            ownerStaffId: p.ownerStaffId,
            ownerName: p.ownerName,
            ownerEmail: p.ownerEmail,
            ownerPhone: p.ownerPhone,
            ownerPasswordHash: p.ownerPasswordHash,
          } satisfies BrandOnboardedPayload,
          metadata: event.metadata,
        },
      ]);
    }
  }
}
