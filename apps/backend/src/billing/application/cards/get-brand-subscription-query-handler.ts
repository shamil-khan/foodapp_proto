import { BrandSubscriptionAddonTable, BrandSubscriptionTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandSubscriptionAddonDto {
  readonly id: string;
  readonly moduleKey: string;
  readonly lockedMonthlyFee: string;
  readonly lockedPerOrderFee: string;
}

export interface BrandSubscriptionDetailsDto {
  readonly id: string;
  readonly brandId: string;
  readonly planId: string;
  readonly planCode: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly brandType: string;
  readonly billingCycle: string;
  readonly lockedMonthlyBaseFee: string;
  readonly lockedCommissionRatePercent: string;
  readonly lockedFreeTurnoverShieldAmount: string;
  readonly settledTurnoverUsed: string;
  readonly lockedDiscountPercent: string;
  readonly promoEndsAt: string | null;
  readonly commitmentEndsAt: string;
  readonly subscriptionStatus: string;
  readonly noticeEffectiveAt: string | null;
  readonly addons: BrandSubscriptionAddonDto[];
}

export interface GetBrandSubscriptionQuery extends Query<BrandSubscriptionDetailsDto> {
  readonly brandId?: string;
}

// Loads locked BrandSubscription terms, free turnover shield usage, and active add-ons via ReadRepository
export class GetBrandSubscriptionQueryHandler
  implements QueryHandler<GetBrandSubscriptionQuery, BrandSubscriptionDetailsDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: GetBrandSubscriptionQuery): Promise<BrandSubscriptionDetailsDto> {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'ledger:entry:read');
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const sCols = BrandSubscriptionTable.cols;
    const sub = await this.readRepo.findOne(
      sqlSelect(BrandSubscriptionTable).whereEq(sCols.brandId, brandId).activeOnly().compile(),
    );
    if (!sub) {
      throw new DomainError('SUBSCRIPTION_NOT_FOUND', 'Brand subscription not found.', 404);
    }

    const aCols = BrandSubscriptionAddonTable.cols;
    const addons = await this.readRepo.findMany(
      sqlSelect(BrandSubscriptionAddonTable)
        .whereEq(aCols.subscriptionId, sub.id)
        .activeOnly()
        .compile(),
    );

    return {
      id: sub.id,
      brandId: sub.brandId,
      planId: sub.planId,
      planCode: sub.planCode,
      countryCode: sub.countryCode,
      currencyCode: sub.currencyCode,
      brandType: sub.brandType,
      billingCycle: sub.billingCycle,
      lockedMonthlyBaseFee: sub.lockedMonthlyBaseFee,
      lockedCommissionRatePercent: sub.lockedCommissionRatePercent,
      lockedFreeTurnoverShieldAmount: sub.lockedFreeTurnoverShieldAmount,
      settledTurnoverUsed: sub.settledTurnoverUsed,
      lockedDiscountPercent: sub.lockedDiscountPercent,
      promoEndsAt: sub.promoEndsAt ? new Date(sub.promoEndsAt).toISOString() : null,
      commitmentEndsAt: new Date(sub.commitmentEndsAt).toISOString(),
      subscriptionStatus: sub.subscriptionStatus,
      noticeEffectiveAt: sub.noticeEffectiveAt
        ? new Date(sub.noticeEffectiveAt).toISOString()
        : null,
      addons: addons.map((a) => ({
        id: a.id,
        moduleKey: a.moduleKey,
        lockedMonthlyFee: a.lockedMonthlyFee,
        lockedPerOrderFee: a.lockedPerOrderFee,
      })),
    };
  }
}
