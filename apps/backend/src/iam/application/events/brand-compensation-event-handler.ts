import type { EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { BrandBootstrap } from '@/iam/application/contracts/brand-bootstrap';

export interface BrandCompensationPayload {
  readonly brandId: string;
  readonly ownerStaffId: string;
}

// Consumes BrandOnboardingCompensationRequested to roll back seeded staff/roles on onboarding failure
export class BrandCompensationEventHandler implements EventHandler<BrandCompensationPayload> {
  private readonly boot: BrandBootstrap;

  constructor(boot: BrandBootstrap) {
    this.boot = boot;
  }

  async execute(event: DomainEvent<BrandCompensationPayload>): Promise<void> {
    await this.boot.purgeBrandRecords(event.payload.brandId, event.payload.ownerStaffId);
  }
}
