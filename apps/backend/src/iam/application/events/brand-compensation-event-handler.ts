import type { EventHandler } from '@/core/application/event-bus';
import type { DomainEvent } from '@/core/domain/domain-event';
import type { BrandOnboardingAdapter } from '@/iam/infrastructure/brand-onboarding-adapter';

export interface BrandCompensationPayload {
  readonly brandId: string;
  readonly ownerStaffId: string;
}

// Consumes BrandOnboardingCompensationRequested to roll back seeded staff/roles on onboarding failure
export class BrandCompensationEventHandler implements EventHandler<BrandCompensationPayload> {
  private readonly onboardingAdapter: BrandOnboardingAdapter;

  constructor(onboardingAdapter: BrandOnboardingAdapter) {
    this.onboardingAdapter = onboardingAdapter;
  }

  async execute(event: DomainEvent<BrandCompensationPayload>): Promise<void> {
    await this.onboardingAdapter.purgeBrandRecords(
      event.payload.brandId,
      event.payload.ownerStaffId,
    );
  }
}
