import type { EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { BrandOnboardingRepository } from '@/iam/application/contracts/brand-onboarding-repository';

export interface BrandCompensationPayload {
  readonly brandId: string;
  readonly ownerStaffId: string;
}

// Consumes BrandOnboardingCompensationRequested to roll back seeded staff/roles on onboarding failure
export class BrandCompensationEventHandler implements EventHandler<BrandCompensationPayload> {
  private readonly boot: BrandOnboardingRepository;

  constructor(boot: BrandOnboardingRepository) {
    this.boot = boot;
  }

  async execute(event: DomainEvent<BrandCompensationPayload>): Promise<void> {
    await this.boot.deleteRolesAndOwner(event.payload.brandId, event.payload.ownerStaffId);
  }
}
