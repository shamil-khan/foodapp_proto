import type { CatalogRepository } from '@/catalog/infrastructure/catalog-repository';
import type { AuthorizationPolicy } from '@/core/application/authorization';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export function assertBrandCatalogAuthority(
  authz: AuthorizationPolicy,
  brandId: string,
): Result<void, DomainError> {
  const access = authz.assertBrandAccess(
    brandId,
    'catalog:items:manage',
    'platform:support:catalog-override',
  );
  if (!access.ok) return access;

  if (!authz.isPlatformAdmin() && !authz.hasPermission('pricing:policy:manage')) {
    return err(
      new DomainError(
        'BRAND_CATALOG_FORBIDDEN',
        'Only brand-level catalog managers can modify brand categories.',
        403,
      ),
    );
  }
  return ok(undefined);
}

export async function authorizeMenuItemScope(params: {
  readonly catalogRepo: CatalogRepository;
  readonly authz: AuthorizationPolicy;
  readonly brandId: string;
  readonly branchId: string | null;
}): Promise<Result<void>> {
  const canBypassBranchPolicy =
    params.authz.isPlatformAdmin() || params.authz.hasPermission('pricing:policy:manage');

  if (!params.branchId) {
    const brandAccess = params.authz.assertBrandAccess(
      params.brandId,
      'catalog:items:manage',
      'platform:support:catalog-override',
    );
    if (!brandAccess.ok) return brandAccess;
    if (!canBypassBranchPolicy) {
      return err(
        new DomainError(
          'BRAND_CATALOG_FORBIDDEN',
          'Only brand-level catalog managers can modify brand-wide menu items.',
          403,
        ),
      );
    }
    return ok(undefined);
  }

  const branchAccess = params.authz.assertBranchAccess(
    params.branchId,
    'catalog:items:manage',
    'platform:support:catalog-override',
  );
  if (!branchAccess.ok) return branchAccess;

  const policy = await params.catalogRepo.getEffectivePricingPolicy(
    params.brandId,
    params.branchId,
  );
  if (!policy.allowBranchLocalItems && !canBypassBranchPolicy) {
    return err(
      new DomainError(
        'BRANCH_LOCAL_ITEMS_FORBIDDEN',
        'Pricing policy does not allow modifying branch-local menu items.',
        403,
      ),
    );
  }
  return ok(undefined);
}
