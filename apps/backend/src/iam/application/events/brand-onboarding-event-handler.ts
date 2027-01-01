import * as crypto from 'node:crypto';
import {
  BRAND_OWNER_ROLE_NAME,
  type BrandType,
  STANDARD_OPERATIONAL_ROLE_NAMES,
  type SystemRoleName,
} from '@foodapp/db';
import { env } from '@/config/env';
import type { EventBus, EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { BrandOnboardingRepository } from '@/iam/application/contracts/brand-onboarding-repository';
import { resolveBrandOwnerEmail } from '@/iam/domain/auth-actor';
import { AppLogger } from '@/logger';

export interface BrandOnboardingPayload {
  readonly brandId: string;
  readonly branchId: string;
  readonly brandType: BrandType;
  readonly enableCustomerDiscounts: boolean;
  readonly ownerStaffId: string;
  readonly ownerName: string;
  readonly ownerEmail?: string;
  readonly ownerUsername?: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

// Consumes BrandOnboarded to seed default brand RBAC roles and bootstrap the owner account
export class BrandOnboardingEventHandler implements EventHandler<BrandOnboardingPayload> {
  private readonly log = new AppLogger('iam-onboarding');
  private readonly boot: BrandOnboardingRepository;
  private readonly eventBus: EventBus;

  constructor(boot: BrandOnboardingRepository, eventBus: EventBus) {
    this.boot = boot;
    this.eventBus = eventBus;
  }

  async execute(event: DomainEvent<BrandOnboardingPayload>): Promise<void> {
    const p = event.payload;
    try {
      // Seed the full operational role hierarchy for both single-site and multi-branch brands
      // using the shared @foodapp/db constant (preserving strict brand/iam context isolation).
      // TODO(subscription-adr): Narrow eligible rights dynamically via BrandEntitlementPort.
      const ownerRoleName: SystemRoleName = BRAND_OWNER_ROLE_NAME;
      const rolesToSeed: readonly SystemRoleName[] = (
        [
          ownerRoleName,
        ] as readonly SystemRoleName[]
      ).concat(STANDARD_OPERATIONAL_ROLE_NAMES);
      const resolvedOwnerEmail = resolveBrandOwnerEmail({
        explicitEmail: p.ownerEmail,
        username: p.ownerUsername,
        ownerStaffId: p.ownerStaffId,
        syntheticEmailDomain: env.syntheticEmailDomain,
      });

      const ownerRoleId = await this.boot.createRolesAndOwner({
        eventId: event.eventId,
        brandId: p.brandId,
        branchId: p.branchId,
        brandType: p.brandType,
        enableCustomerDiscounts: p.enableCustomerDiscounts,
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
          eventType: 'IamBrandOnboardingCompleted',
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
      this.log
        .error`IAM onboarding failed for brand=${p.brandId}: ${error instanceof Error ? error.message : String(error)}`;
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
            failedStep: 'IAM_ONBOARDING',
            reason: error instanceof Error ? error.message : String(error),
          },
          metadata: event.metadata,
        },
      ]);
    }
  }
}
