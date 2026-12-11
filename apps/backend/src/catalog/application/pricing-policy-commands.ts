import * as crypto from 'node:crypto';
import type { MenuPricingPolicyMode } from '@foodapp/db';
import { PricingPolicyAggregate } from '@/catalog/domain/pricing-policy-aggregate';
import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpsertPricingPolicyCommand extends Command<Result<void>> {
  readonly brandId: string;
  readonly branchId?: string | null;
  readonly menuPricingMode: MenuPricingPolicyMode;
  readonly maxDirectPriceDeltaPercent: number;
  readonly allowBranchLocalItems: boolean;
  readonly maxDirectOrderDiscountPercent: number;
  readonly allowFullCompWaiveOff: boolean;
  readonly requireReasonForCompOrDiscount: boolean;
  readonly maxDirectRefundAmount: number;
}

/**
 * Configures a brand-wide or branch-specific PricingPolicy via PricingPolicyAggregate
 * and persists + publishes domain events post-commit via CatalogRepository.
 */
export class UpsertPricingPolicyHandler
  implements CommandHandler<UpsertPricingPolicyCommand, Result<void>>
{
  private readonly catalogRepo: CatalogRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(catalogRepo: CatalogRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.catalogRepo = catalogRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpsertPricingPolicyCommand): Promise<Result<void>> {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'pricing:policy:manage');
    if (!access.ok) return access;

    const targetBranchId = cmd.branchId ?? null;
    if (targetBranchId) {
      const brandBranchIds = await this.catalogRepo.listActiveBranchIdsForBrand(cmd.brandId);
      if (!brandBranchIds.includes(targetBranchId)) {
        return err(
          new DomainError('BRANCH_NOT_FOUND', 'Target branch does not belong to brand.', 404),
        );
      }
    }

    const existingId = await this.catalogRepo.findPricingPolicyId(cmd.brandId, targetBranchId);
    const policyId = existingId ?? crypto.randomUUID();
    const aggRes = PricingPolicyAggregate.createOrConfigure(
      policyId,
      {
        ...cmd,
        branchId: targetBranchId,
      },
      existingId ? 1 : 0,
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.catalogRepo.savePricingPolicyAggregate({
      aggregate: aggRes.value,
      isNew: existingId === null,
      actorId: this.request.actorId,
    });

    return ok(undefined);
  }
}
