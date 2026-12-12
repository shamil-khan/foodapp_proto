import {
  BrandBranchTable,
  BrandTable,
  PosTerminalDeviceTable,
  sqlSelect,
  sqlUpdate,
  type TerminalMode,
  type UnitOfWork,
} from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import {
  hashDeviceSecretToken,
  isIpInCidrList,
  resolvePosHostBrandHandle,
} from '@/iam/domain/device-pairing';

export type ResolvedDeviceGateStatus =
  | {
      readonly status: 'UNPAIRED';
      readonly brandHandle: string | null;
      readonly reason: string;
    }
  | {
      readonly status: 'REVOKED' | 'SUSPENDED' | 'IP_BLOCKED' | 'TENANT_MISMATCH';
      readonly brandHandle: string | null;
      readonly reason: string;
    }
  | {
      readonly status: 'PAIRED';
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly brandId: string;
      readonly brandHandle: string;
      readonly brandName: string;
      readonly countryCode: string;
      readonly currencyCode: string;
      readonly branchId: string;
      readonly branchName: string;
      readonly branchKey: string;
      readonly city: string;
      readonly cityKey: string;
    };

export interface ResolveDeviceContextQuery extends Query<ResolvedDeviceGateStatus> {
  readonly hostHeader?: string | null;
  readonly rawDeviceToken?: string | null;
  readonly clientIp?: string | null;
}

export class ResolveDeviceContextHandler
  implements QueryHandler<ResolveDeviceContextQuery, ResolvedDeviceGateStatus>
{
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  async execute(query: ResolveDeviceContextQuery): Promise<ResolvedDeviceGateStatus> {
    const hostBrandHandle = resolvePosHostBrandHandle(query.hostHeader);

    if (!query.rawDeviceToken || query.rawDeviceToken.trim().length < 16) {
      return {
        status: 'UNPAIRED',
        brandHandle: hostBrandHandle,
        reason: 'Terminal is not paired to any branch.',
      };
    }

    const tokenHash = hashDeviceSecretToken(query.rawDeviceToken.trim());
    const dCols = PosTerminalDeviceTable.cols;
    const device = await this.uow.queryOne(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.brandId,
          dCols.branchId,
          dCols.deviceCode,
          dCols.label,
          dCols.terminalMode,
          dCols.status,
          dCols.pairedByStaffId,
        ])
        .whereEq(dCols.tokenHash, tokenHash)
        .activeOnly()
        .compile(),
    );

    if (!device) {
      return {
        status: 'UNPAIRED',
        brandHandle: hostBrandHandle,
        reason: 'Terminal pairing token is invalid or unrecognized.',
      };
    }

    if (device.status === 'REVOKED') {
      return {
        status: 'REVOKED',
        brandHandle: hostBrandHandle,
        reason: 'This terminal has been revoked by a manager.',
      };
    }

    const rCols = BrandTable.cols;
    const brand = await this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.name,
          rCols.handle,
          rCols.countryCode,
          rCols.currencyCode,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.id, device.brandId)
        .activeOnly()
        .compile(),
    );

    if (!brand?.isActiveOverride) {
      return {
        status: 'SUSPENDED',
        brandHandle: hostBrandHandle,
        reason: 'Brand tenant is inactive or suspended.',
      };
    }

    if (hostBrandHandle && brand.handle.toLowerCase() !== hostBrandHandle) {
      return {
        status: 'TENANT_MISMATCH',
        brandHandle: hostBrandHandle,
        reason: 'Terminal belongs to a different restaurant brand than this POS host.',
      };
    }

    const bCols = BrandBranchTable.cols;
    const branch = await this.uow.queryOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
          bCols.branchKey,
          bCols.city,
          bCols.cityKey,
          bCols.isActive,
          bCols.allowedCidrs,
        ])
        .whereEq(bCols.id, device.branchId)
        .whereEq(bCols.brandId, brand.id)
        .activeOnly()
        .compile(),
    );

    if (!branch?.isActive) {
      return {
        status: 'SUSPENDED',
        brandHandle: brand.handle,
        reason: 'Assigned branch is inactive.',
      };
    }

    if (!isIpInCidrList(query.clientIp, branch.allowedCidrs)) {
      return {
        status: 'IP_BLOCKED',
        brandHandle: brand.handle,
        reason: 'Terminal IP address is outside the branch allowlist.',
      };
    }

    await this.uow.execute(
      sqlUpdate(PosTerminalDeviceTable)
        .set({
          lastSeenAt: new Date(),
          ...(device.status === 'PRE_PROVISIONED'
            ? {
                status: 'ACTIVE',
              }
            : {}),
        })
        .withAuditBump(device.pairedByStaffId ?? device.id)
        .whereEq(dCols.id, device.id)
        .whereNull(dCols.deletedAt)
        .compile(),
    );

    return {
      status: 'PAIRED',
      deviceId: device.id,
      deviceCode: device.deviceCode,
      terminalLabel: device.label,
      terminalMode: device.terminalMode as TerminalMode,
      brandId: brand.id,
      brandHandle: brand.handle,
      brandName: brand.name,
      countryCode: brand.countryCode,
      currencyCode: brand.currencyCode,
      branchId: branch.id,
      branchName: branch.name,
      branchKey: branch.branchKey,
      city: branch.city,
      cityKey: branch.cityKey,
    };
  }
}
