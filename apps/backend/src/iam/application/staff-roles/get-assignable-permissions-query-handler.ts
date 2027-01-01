import type { Query, QueryHandler } from '@/core/application/cqrs';
import {
  BRAND_PERMISSION_CATALOG,
  BRAND_PERMISSIONS,
  type BrandPermission,
  type BrandPermissionCatalogEntry,
} from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { BrandEntitlements } from '@/iam/application/contracts/brand-entitlements';
import type { RiskPolicyLookupEntry } from '@/iam/domain/terminal-pairing';

export interface AssignablePermissionsResponseDto {
  readonly permissions: readonly BrandPermission[];
  readonly riskPolicies: readonly RiskPolicyLookupEntry[];
  readonly catalog: readonly BrandPermissionCatalogEntry[];
}

export interface GetAssignablePermissionsQuery extends Query<AssignablePermissionsResponseDto> {
  readonly brandId?: string;
}

// Loads live PermissionRiskLevel policies from PostgreSQL and filters the assignable tenant permissions
// catalog through BrandEntitlements when a brandId is supplied (excluding owner-only 'brand:ownership').
// TODO(subscription-adr): Consider exposing plan-locked permissions with upgrade metadata instead of
// filtering them out once Subscription/Billing plans are finalized.
export class GetAssignablePermissionsQueryHandler
  implements QueryHandler<GetAssignablePermissionsQuery, AssignablePermissionsResponseDto>
{
  private readonly directory: BrandDirectory;
  private readonly entitlements: BrandEntitlements;

  constructor(directory: BrandDirectory, entitlements: BrandEntitlements) {
    this.directory = directory;
    this.entitlements = entitlements;
  }

  async execute(
    query: GetAssignablePermissionsQuery = {},
  ): Promise<AssignablePermissionsResponseDto> {
    const [policyMap, eligibleSet] = await Promise.all([
      this.directory.loadPermissionRiskPolicies(),
      this.loadEligiblePermissionSet(query.brandId),
    ]);
    const riskPolicies = Array.from(policyMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);

    const catalog: BrandPermissionCatalogEntry[] = BRAND_PERMISSION_CATALOG.filter(
      (entry) => !entry.isOwnerOnly && eligibleSet.has(entry.key),
    ).map((entry) => {
      const liveTier = policyMap.get(entry.riskLevel);
      if (!liveTier) return entry;
      return {
        key: entry.key,
        group: entry.group,
        moduleKey: entry.moduleKey,
        label: entry.label,
        description: entry.description,
        riskLevel: entry.riskLevel,
        isOwnerOnly: entry.isOwnerOnly,
        riskLabel: liveTier.label,
        riskDescription: liveTier.description,
        requiresConsent: liveTier.requiresConsent,
        requiresAuditReason: liveTier.requiresAuditReason,
      };
    });

    return {
      permissions: catalog.map((entry) => entry.key as BrandPermission),
      riskPolicies,
      catalog,
    };
  }

  private async loadEligiblePermissionSet(brandId?: string): Promise<ReadonlySet<string>> {
    if (!brandId) return new Set<string>(BRAND_PERMISSIONS);
    const snapshot = await this.entitlements.getBrandEntitlements(brandId);
    return new Set<string>(snapshot.eligiblePermissions);
  }
}
