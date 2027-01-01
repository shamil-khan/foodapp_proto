import {
  BrandBranchTable,
  BrandTable,
  PosTerminalDeviceTable,
  sqlSelect,
  type TerminalMode,
} from '@foodapp/db';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { IdentityDirectory } from '@/iam/application/contracts/identity-directory';
import { isIpInCidrList, resolvePosHostBrandHandle } from '@/iam/domain/terminal-pairing';

export type ResolvedTerminalGateStatus =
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

export interface ResolveTerminalContextQuery extends Query<ResolvedTerminalGateStatus> {
  readonly hostHeader?: string | null;
  readonly rawDeviceToken?: string | null;
  readonly clientIp?: string | null;
}

// Evaluates terminal pairing cookie, brand/branch status, and IP allowlist on the POS device gate
export class ResolveTerminalContextQueryHandler
  implements QueryHandler<ResolveTerminalContextQuery, ResolvedTerminalGateStatus>
{
  private readonly readRepo: ReadRepository;
  private readonly directory: IdentityDirectory;
  private readonly crypto: CredentialCrypto;

  constructor(
    readRepo: ReadRepository,
    directory: IdentityDirectory,
    cryptoService: CredentialCrypto,
  ) {
    this.readRepo = readRepo;
    this.directory = directory;
    this.crypto = cryptoService;
  }

  async execute(query: ResolveTerminalContextQuery): Promise<ResolvedTerminalGateStatus> {
    const hostBrandHandle = resolvePosHostBrandHandle(query.hostHeader);

    if (!query.rawDeviceToken || query.rawDeviceToken.trim().length < 16) {
      return {
        status: 'UNPAIRED',
        brandHandle: hostBrandHandle,
        reason: 'Terminal is not paired to any branch.',
      };
    }

    const tokenHash = this.crypto.hashDeviceSecretToken(query.rawDeviceToken.trim());
    const dCols = PosTerminalDeviceTable.cols;
    const device = await this.readRepo.findOne(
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
    const brand = await this.readRepo.findOne(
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
    const branch = await this.readRepo.findOne(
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

    // Record heartbeat timestamp and transition PRE_PROVISIONED terminals to ACTIVE on first check-in
    await this.directory.markDeviceSeen(
      device.id,
      device.status,
      device.pairedByStaffId ?? device.id,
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
