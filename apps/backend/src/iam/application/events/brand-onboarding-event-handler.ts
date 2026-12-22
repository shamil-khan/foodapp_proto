import * as crypto from 'node:crypto';
import type { SystemRoleName } from '@foodapp/db';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { BrandOnboardingAdapter } from '@/iam/infrastructure/brand-onboarding-adapter';

export interface BrandOnboardingPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly isMultiBranchEnterprise: boolean;
  readonly ownerStaffId: string;
  readonly ownerName: string;
  readonly ownerEmail?: string;
  readonly ownerUsername?: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

// Consumes BrandProvisioned to seed default brand RBAC roles and bootstrap the owner account
export class BrandOnboardingEventHandler implements EventHandler<BrandOnboardingPayload> {
  private readonly onboardingAdapter: BrandOnboardingAdapter;
  private readonly eventBus: EventBus;

  constructor(onboardingAdapter: BrandOnboardingAdapter, eventBus: EventBus) {
    this.onboardingAdapter = onboardingAdapter;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BrandOnboardingPayload>): Promise<void> {
    const p = event.payload;
    try {
      const rolesToSeed: readonly SystemRoleName[] = p.isMultiBranchEnterprise
        ? [
            'BRAND_OWNER',
            'OPERATIONAL_MANAGER',
            'BRANCH_MANAGER',
            'SHIFT_SUPERVISOR',
            'CASHIER',
            'KITCHEN_STAFF',
          ]
        : [
            'OWNER',
            'STAFF',
          ];
      const ownerRoleName: SystemRoleName = p.isMultiBranchEnterprise ? 'BRAND_OWNER' : 'OWNER';
      const resolvedOwnerEmail =
        p.ownerEmail ?? `${p.ownerUsername ?? p.ownerStaffId.slice(0, 8)}@owner.foodapp.local`;

      const ownerRoleId = await this.onboardingAdapter.seedBrandRolesAndOwner({
        eventId: event.eventId,
        brandId: p.brandId,
        branchId: p.branchId,
        rolesToSeed,
        ownerRoleName,
        ownerStaffId: p.ownerStaffId,
        ownerName: p.ownerName,
        ownerEmail: resolvedOwnerEmail,
        ownerPhone: p.ownerPhone,
        ownerPasswordHash: p.ownerPasswordHash,
        actorId: event.metadata.actorId,
      });

      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'IamOnboarding',
          eventType: 'BrandOwnerBootstrapped',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            branchId: p.branchId,
            ownerStaffId: p.ownerStaffId,
            ownerRoleId,
          },
          metadata: event.metadata,
        },
      ]);
    } catch (error) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: p.brandId,
          aggregateType: 'IamOnboarding',
          eventType: 'BrandOnboardingStepFailed',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: p.brandId,
            branchId: p.branchId,
            ownerStaffId: p.ownerStaffId,
            failedStep: 'IAM_OWNER_BOOTSTRAP',
            reason: error instanceof Error ? error.message : String(error),
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
