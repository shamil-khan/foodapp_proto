import {
  BrandBranchTable,
  type MenuPricingPolicyMode,
  PricingPolicyTable,
  sqlSelect,
} from '@foodapp/db';
import {
  DEFAULT_PRICING_POLICY,
  type PricingPolicyConfig,
} from '@/catalog/domain/pricing-workflow';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface GetPricingPolicyQuery extends Query<PricingPolicyConfig> {
  readonly brandId: string;
  readonly branchId?: string | null;
}

// Resolves branch-specific pricing policy override or falls back to brand-wide / default policy
export async function queryEffectivePricingPolicy(
  readRepo: ReadRepository,
  brandId: string,
  branchId: string | null,
): Promise<PricingPolicyConfig> {
  const pCols = PricingPolicyTable.cols;
  const rows = await readRepo.findMany(
    sqlSelect(PricingPolicyTable)
      .select([
        pCols.branchId,
        pCols.menuPricingMode,
        pCols.maxDirectPriceDeltaPercent,
        pCols.allowBranchLocalItems,
        pCols.maxDirectOrderDiscountPercent,
        pCols.allowFullCompWaiveOff,
        pCols.requireReasonForCompOrDiscount,
        pCols.maxDirectRefundAmount,
      ])
      .whereEq(pCols.brandId, brandId)
      .activeOnly()
      .compile(),
  );

  const chosen =
    (branchId ? rows.find((r) => r.branchId === branchId) : undefined) ??
    rows.find((r) => r.branchId === null);

  if (!chosen) {
    return DEFAULT_PRICING_POLICY;
  }

  return {
    menuPricingMode: chosen.menuPricingMode as MenuPricingPolicyMode,
    maxDirectPriceDeltaPercent: Number.parseFloat(chosen.maxDirectPriceDeltaPercent),
    allowBranchLocalItems: chosen.allowBranchLocalItems,
    maxDirectOrderDiscountPercent: Number.parseFloat(chosen.maxDirectOrderDiscountPercent),
    allowFullCompWaiveOff: chosen.allowFullCompWaiveOff,
    requireReasonForCompOrDiscount: chosen.requireReasonForCompOrDiscount,
    maxDirectRefundAmount: Number.parseFloat(chosen.maxDirectRefundAmount),
  };
}

// Fetches the effective pricing workflow & POS discount/refund caps for a brand or branch
export class GetPricingPolicyQueryHandler
  implements QueryHandler<GetPricingPolicyQuery, PricingPolicyConfig>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy) {
    this.readRepo = readRepo;
    this.authz = authz;
  }

  async execute(query: GetPricingPolicyQuery): Promise<PricingPolicyConfig> {
    const access = this.authz.assertBrandAccess(query.brandId);
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    if (query.branchId) {
      const bCols = BrandBranchTable.cols;
      const branch = await this.readRepo.findOne(
        sqlSelect(BrandBranchTable)
          .select([
            bCols.brandId,
          ])
          .whereEq(bCols.id, query.branchId)
          .activeOnly()
          .compile(),
      );
      if (!branch || branch.brandId !== query.brandId) {
        throw new DomainError('BRANCH_NOT_FOUND', 'Branch does not belong to target brand.', 404);
      }
    }

    return queryEffectivePricingPolicy(this.readRepo, query.brandId, query.branchId ?? null);
  }
}
