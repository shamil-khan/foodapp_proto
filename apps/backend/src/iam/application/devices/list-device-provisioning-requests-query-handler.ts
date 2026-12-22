import {
  DeviceProvisioningRequestTable,
  type DeviceProvisioningStatus,
  sqlSelect,
  type TerminalMode,
} from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface DeviceProvisioningRequestDto {
  readonly id: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly requestedByStaffId: string;
  readonly quantity: number;
  readonly terminalMode: TerminalMode;
  readonly hardwareNotes: string | null;
  readonly shippingAddress: string;
  readonly status: DeviceProvisioningStatus;
  readonly fulfilledByPlatformUserId: string | null;
  readonly createdAt: string;
}

export interface ListDeviceProvisioningRequestsQuery extends Query<DeviceProvisioningRequestDto[]> {
  readonly brandId?: string;
}

// Lists hardware provisioning requests for the active brand (or all brands for platform admins)
export class ListDeviceProvisioningRequestsQueryHandler
  implements QueryHandler<ListDeviceProvisioningRequestsQuery, DeviceProvisioningRequestDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(
    query: ListDeviceProvisioningRequestsQuery,
  ): Promise<DeviceProvisioningRequestDto[]> {
    const pCols = DeviceProvisioningRequestTable.cols;
    const builder = sqlSelect(DeviceProvisioningRequestTable).activeOnly();

    if (this.authz.isPlatformAdmin()) {
      const permCheck = this.authz.assertPermission('platform:devices:provision');
      if (!permCheck.ok) {
        throw new DomainError(permCheck.error.code, permCheck.error.message, 403);
      }
      if (query.brandId) {
        builder.whereEq(pCols.brandId, query.brandId);
      }
    } else {
      const brandId = query.brandId ?? this.request.brandId;
      if (!brandId) {
        throw new DomainError('MISSING_TENANT', 'brandId is required.', 403);
      }
      const access = this.authz.assertBrandAccess(brandId, 'pos:devices:pair');
      if (!access.ok) {
        throw new DomainError(access.error.code, access.error.message, 403);
      }
      builder.whereEq(pCols.brandId, brandId);
    }

    const rows = await this.readRepo.findMany(builder.orderBy(pCols.createdAt, 'DESC').compile());
    return rows.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      branchId: r.branchId,
      requestedByStaffId: r.requestedByStaffId,
      quantity: r.quantity,
      terminalMode: r.terminalMode as TerminalMode,
      hardwareNotes: r.hardwareNotes,
      shippingAddress: r.shippingAddress,
      status: r.status as DeviceProvisioningStatus,
      fulfilledByPlatformUserId: r.fulfilledByPlatformUserId,
      createdAt: new Date(r.createdAt).toISOString(),
    }));
  }
}
