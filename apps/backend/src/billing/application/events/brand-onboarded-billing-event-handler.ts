import * as crypto from 'node:crypto';
import {
  BillingComplianceAuditLogTable,
  BrandPaymentCardTable,
  BrandSubscriptionAddonTable,
  BrandSubscriptionTable,
  ProcessedEventTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import type { BrandOnboardedBillingPayload } from '@/billing/domain/billing-events';
import { BrandSubscriptionAggregate } from '@/billing/domain/brand-subscription-aggregate';
import type { BillingLookupAdapter } from '@/billing/infrastructure/billing-lookup-adapter';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';
import type { BillingPricingModel } from '@/core/domain/shared-types';

// Consumes BrandOnboarded to lock initial BrandSubscription, add-ons, and immutable legal acceptance audit log
export class BrandOnboardedBillingEventHandler
  implements EventHandler<BrandOnboardedBillingPayload>
{
  public static readonly CONSUMER_NAME = 'BrandOnboardedBillingEventHandler';
  private readonly uow: UnitOfWork;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BillingLookupAdapter;
  private readonly eventBus: EventBus;

  constructor(
    uow: UnitOfWork,
    committer: DomainEventCommitter,
    lookup: BillingLookupAdapter,
    eventBus: EventBus,
  ) {
    this.uow = uow;
    this.committer = committer;
    this.lookup = lookup;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BrandOnboardedBillingPayload>): Promise<void> {
    const p = event.payload;
    const pCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(
      event.eventId,
      BrandOnboardedBillingEventHandler.CONSUMER_NAME,
    );

    const claimed = await this.uow.queryOne(
      sqlInsert(ProcessedEventTable)
        .values({
          eventId: claimId,
          consumerName: BrandOnboardedBillingEventHandler.CONSUMER_NAME,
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

    try {
      const plan = await this.lookup.findBillingPlanById(p.planId);
      if (!plan) {
        throw new Error(`BillingPlanPolicy ${p.planId} not found during onboarding`);
      }
      const discount = await this.lookup.findActiveDiscountPolicy(p.countryCode);
      const addonPolicies = await Promise.all(
        p.addonModuleKeys.map(async (modKey) => ({
          modKey,
          policy: await this.lookup.findAddonPolicy(p.countryCode, modKey),
        })),
      );
      const duplicateShieldReason = await this.lookup.isDuplicateFreeShieldClaim({
        brandId: p.brandId,
        countryCode: p.countryCode,
        postcodeSector: p.postcodeSector,
        streetAddress: p.streetAddress,
        payoutAccountId: p.payoutAccountId,
      });
      const effectiveShieldAmount = duplicateShieldReason ? '0.00' : plan.freeTurnoverShieldAmount;
      const subscriptionId = crypto.randomUUID();

      const aggRes = BrandSubscriptionAggregate.lockInitialSubscription(
        subscriptionId,
        {
          brandId: p.brandId,
          planId: plan.id,
          planCode: plan.planCode,
          pricingModel: plan.pricingModel as BillingPricingModel,
          countryCode: p.countryCode,
          currencyCode: p.currencyCode,
          brandType: p.brandType,
          billingCycle: p.billingCycle,
          monthlyBaseFee: plan.monthlyBaseFee,
          commissionRatePercent: plan.commissionRatePercent,
          freeTurnoverShieldAmount: effectiveShieldAmount,
          halfYearlyDiscountPercent: discount?.halfYearlyDiscountPercent ?? '0.00',
          yearlyDiscountPercent: discount?.yearlyDiscountPercent ?? '0.00',
          launchPromoPercent: discount?.launchPromoPercent ?? '0.00',
          launchPromoMonths: discount?.launchPromoMonths ?? 0,
          addonModuleKeys: p.addonModuleKeys,
        },
        {
          requestId: event.metadata.requestId,
          actorId: event.metadata.actorId,
          brandId: p.brandId,
        },
      );
      if (!aggRes.ok) {
        throw aggRes.error;
      }

      await this.committer.commit(aggRes.value);

      const snap = aggRes.value.snapshot;
      await this.uow.transaction(async (tx) => {
        await tx.execute(
          sqlInsert(BrandSubscriptionTable)
            .values({
              id: snap.id,
              brandId: snap.brandId,
              planId: snap.planId,
              planCode: snap.planCode,
              countryCode: snap.countryCode,
              currencyCode: snap.currencyCode,
              brandType: snap.brandType,
              billingCycle: snap.billingCycle,
              lockedMonthlyBaseFee: snap.lockedMonthlyBaseFee,
              lockedCommissionRatePercent: snap.lockedCommissionRatePercent,
              lockedFreeTurnoverShieldAmount: snap.lockedFreeTurnoverShieldAmount,
              settledTurnoverUsed: '0.00',
              lockedDiscountPercent: snap.lockedDiscountPercent,
              promoEndsAt: snap.promoEndsAt ? new Date(snap.promoEndsAt) : null,
              commitmentEndsAt: new Date(snap.commitmentEndsAt),
              subscriptionStatus: snap.subscriptionStatus,
              createdBy: event.metadata.actorId,
              updatedBy: event.metadata.actorId,
            })
            .compile(),
        );

        for (const { modKey, policy: addonPolicy } of addonPolicies) {
          await tx.execute(
            sqlInsert(BrandSubscriptionAddonTable)
              .values({
                subscriptionId: snap.id,
                moduleKey: modKey,
                lockedMonthlyFee: addonPolicy?.monthlyFee ?? '0.00',
                lockedPerOrderFee: addonPolicy?.perOrderFee ?? '0.00',
                createdBy: event.metadata.actorId,
                updatedBy: event.metadata.actorId,
              })
              .compile(),
          );
        }

        await tx.execute(
          sqlInsert(BillingComplianceAuditLogTable)
            .values({
              brandId: p.brandId,
              subscriptionId: snap.id,
              agreementId: p.agreementId,
              eventType: 'AGREEMENT_ACCEPTED_AND_TERM_LOCKED',
              agreementVersion: p.termsAcceptedVersion,
              actorId: p.ownerStaffId,
              actorSource: 'POS_STAFF',
              actorIp: p.acceptedIp,
              actorUserAgent: p.acceptedUserAgent,
              reason: `Initial onboarding accepted regional legal terms v${p.termsAcceptedVersion} on plan ${snap.planCode}`,
            })
            .compile(),
        );

        if (p.paymentMethodToken?.trim()) {
          await tx.execute(
            sqlInsert(BrandPaymentCardTable)
              .values({
                brandId: p.brandId,
                gatewayCode: p.selectedGatewayCode,
                gatewayCustomerId: `cus_${p.brandId.slice(0, 8)}`,
                paymentMethodToken: p.paymentMethodToken.trim(),
                cardBrand: 'CARD',
                last4: p.paymentMethodToken.trim().slice(-4).padStart(4, '0'),
                expiryMonth: 12,
                expiryYear: new Date().getUTCFullYear() + 3,
                holderName: p.ownerName,
                billingPostcode: p.postcodeSector,
                billingCountryCode: p.countryCode,
                isPrimary: true,
                status: 'ACTIVE',
                createdBy: event.metadata.actorId,
                updatedBy: event.metadata.actorId,
              })
              .compile(),
          );
        }

        if (duplicateShieldReason) {
          await tx.execute(
            sqlInsert(BillingComplianceAuditLogTable)
              .values({
                brandId: p.brandId,
                subscriptionId: snap.id,
                eventType: 'FREE_SHIELD_DEDUPLICATED',
                actorId: event.metadata.actorId,
                actorSource: 'SYSTEM',
                reason: duplicateShieldReason,
              })
              .compile(),
          );
        }
      });

      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'BrandSubscriptionAggregate',
          eventType: 'BillingBrandOnboardingCompleted',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            subscriptionId: snap.id,
          },
          metadata: event.metadata,
        },
      ]);
    } catch (error) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'BrandSubscriptionAggregate',
          eventType: 'BrandOnboardingStepFailed',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            branchId: p.branchId,
            ownerStaffId: p.ownerStaffId,
            failedStep: 'BILLING_ONBOARDING',
            reason: error instanceof Error ? error.message : String(error),
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
