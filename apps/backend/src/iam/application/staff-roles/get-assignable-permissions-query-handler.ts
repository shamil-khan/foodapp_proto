import {
  TENANT_PERMISSION_CATALOG,
  TENANT_PERMISSIONS,
  type TenantPermission,
  type TenantPermissionCatalogEntry,
} from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';

export interface AssignableRightsResponseDto {
  readonly rights: readonly TenantPermission[];
  readonly catalog: readonly TenantPermissionCatalogEntry[];
}

export interface GetAssignablePermissionsQuery extends Query<AssignableRightsResponseDto> {}

// Returns the system-defined tenant permission keys and grouped catalog metadata
export class GetAssignablePermissionsQueryHandler
  implements QueryHandler<GetAssignablePermissionsQuery, AssignableRightsResponseDto>
{
  async execute(): Promise<AssignableRightsResponseDto> {
    return {
      rights: TENANT_PERMISSIONS,
      catalog: TENANT_PERMISSION_CATALOG,
    };
  }
}
