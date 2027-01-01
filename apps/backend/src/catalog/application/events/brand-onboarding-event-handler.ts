import * as crypto from 'node:crypto';
import {
  BrandDiscountPresetTable,
  type BrandType,
  CatalogBranchProjectionTable,
  CatalogItemTable,
  CatalogSnapshotTable,
  CategoryTable,
  PricingPolicyTable,
  ProcessedEventTable,
  sqlInsert,
  type UnitOfWork,
} from '@foodapp/db';
import { CatalogSnapshotBuilder } from '@/catalog/domain/catalog-snapshot-builder';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import { consumerScopedEventId, type DomainEvent } from '@/core/domain/domain-event';

export interface BrandRegisteredCatalogPayload {
  readonly brandId: string;
  readonly brandName: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly postcodeSector: string;
  readonly brandType: BrandType;
  readonly enableCustomerDiscounts: boolean;
  readonly ownerStaffId: string;
}

// Idempotent EventHandler initializing pricing policy, branch projection, starter category/dish & snapshot on BrandProvisioned
export class BrandOnboardingEventHandler implements EventHandler<BrandRegisteredCatalogPayload> {
  public static readonly CONSUMER_NAME = 'BrandOnboardingEventHandler';
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;

  constructor(uow: UnitOfWork, eventBus: EventBus) {
    this.uow = uow;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BrandRegisteredCatalogPayload>): Promise<void> {
    const p = event.payload;
    const { brandId, branchId } = p;
    const actorId = event.metadata.actorId;
    const prCols = ProcessedEventTable.cols;
    const claimId = consumerScopedEventId(event.eventId, BrandOnboardingEventHandler.CONSUMER_NAME);

    try {
      const initialized = await this.uow.transaction(async (tx) => {
        const claimed = await tx.queryOne(
          sqlInsert(ProcessedEventTable)
            .values({
              eventId: claimId,
              consumerName: BrandOnboardingEventHandler.CONSUMER_NAME,
            })
            .onConflictDoNothing([
              prCols.eventId,
            ])
            .returning([
              prCols.eventId,
            ])
            .compile(),
        );
        if (!claimed) return false;

        await tx.execute(
          sqlInsert(PricingPolicyTable)
            .values({
              brandId,
              branchId: null,
              menuPricingMode: 'THRESHOLD_HYBRID',
              maxDirectPriceDeltaPercent: '10.00',
              allowBranchLocalItems: true,
              maxDirectOrderDiscountPercent: '15.00',
              allowFullCompWaiveOff: false,
              requireReasonForCompOrDiscount: true,
              maxDirectRefundAmount: '25.00',
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );

        await tx.execute(
          sqlInsert(CatalogBranchProjectionTable)
            .values({
              branchId,
              brandId,
              brandName: p.brandName,
              countryCode: p.countryCode,
              currencyCode: p.currencyCode,
              branchName: p.branchName,
              postcodeSector: p.postcodeSector,
              catalogSelectionMode: 'OPT_OUT_DEFAULT',
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );

        if (p.enableCustomerDiscounts) {
          const presets = [
            {
              label: 'Staff Meal 10%',
              discountType: 'PERCENTAGE' as const,
              discountValue: '10.00',
              sortOrder: 10,
            },
            {
              label: 'Service Recovery 15%',
              discountType: 'PERCENTAGE' as const,
              discountValue: '15.00',
              sortOrder: 20,
            },
            {
              label: 'Manager Goodwill 25%',
              discountType: 'PERCENTAGE' as const,
              discountValue: '25.00',
              sortOrder: 30,
            },
          ];
          for (const preset of presets) {
            await tx.execute(
              sqlInsert(BrandDiscountPresetTable)
                .values({
                  brandId,
                  label: preset.label,
                  discountType: preset.discountType,
                  discountValue: preset.discountValue,
                  isActive: true,
                  sortOrder: preset.sortOrder,
                  createdBy: actorId,
                  updatedBy: actorId,
                })
                .compile(),
            );
          }
        }

        const categoryId = crypto.randomUUID();
        await tx.execute(
          sqlInsert(CategoryTable)
            .values({
              id: categoryId,
              brandId,
              name: 'Signature Mains',
              sortWeight: 1,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );

        const vatRate = p.countryCode === 'US' ? '0.00' : '20.00';
        const menuItemId = crypto.randomUUID();
        await tx.execute(
          sqlInsert(CatalogItemTable)
            .values({
              id: menuItemId,
              categoryId,
              branchId: null,
              name: 'House Classic Special',
              description: 'Starter signature dish created during brand onboarding.',
              basePrice: '12.50',
              vatRate,
              allergenFlags: [],
              ingredientTags: [
                '#chef-special',
              ],
              kdsTarget: 'KITCHEN_SCREEN',
              isActive: true,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );

        const initialSnap = new CatalogSnapshotBuilder()
          .setBranchContext({
            brandId,
            branchId,
            brandName: p.brandName,
            countryCode: p.countryCode,
            currencyCode: p.currencyCode,
            branchName: p.branchName,
            postcodeSector: p.postcodeSector,
          })
          .addCategory(categoryId, 'Signature Mains', 1)
          .addMenuItem(categoryId, {
            id: menuItemId,
            name: 'House Classic Special',
            description: 'Starter signature dish created during brand onboarding.',
            basePrice: 12.5,
            effectivePrice: 12.5,
            vatRate: Number(vatRate),
            allergenFlags: [],
            ingredientTags: [
              '#chef-special',
            ],
            kdsTarget: 'KITCHEN_SCREEN',
            imageUrl: null,
            isBranchLocal: false,
            modifiers: [],
          })
          .build();

        await tx.execute(
          sqlInsert(CatalogSnapshotTable)
            .values({
              branchId,
              versionHash: initialSnap.versionHash,
              serializedMenu: initialSnap as unknown as Record<string, unknown>,
              createdBy: actorId,
              updatedBy: actorId,
            })
            .compile(),
        );

        return true;
      });

      if (!initialized) return;

      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: brandId,
          aggregateType: 'BrandCatalogOnboarding',
          eventType: 'CatalogBrandOnboardingCompleted',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId,
            branchId,
          },
          metadata: event.metadata,
        },
      ]);
    } catch (error) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: brandId,
          aggregateType: 'BrandCatalogOnboarding',
          eventType: 'BrandOnboardingStepFailed',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId,
            branchId,
            ownerStaffId: p.ownerStaffId,
            failedStep: 'CATALOG_ONBOARDING',
            reason: error instanceof Error ? error.message : String(error),
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
