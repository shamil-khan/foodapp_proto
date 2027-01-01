import {
  type PosDeviceStatus,
  PosTerminalDeviceTable,
  sqlSelect,
  type TerminalMode,
} from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import type {
  ActiveTerminalStaffSession,
  TerminalSessionTracker,
} from '@/iam/application/contracts/terminal-session-tracker';

export interface PosTerminalSummaryDto {
  readonly id: string;
  readonly brandId: string;
  readonly branchId: string;
  readonly deviceCode: string;
  readonly stationNumber: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly status: PosDeviceStatus;
  readonly pairedByStaffId: string | null;
  readonly hardwarePlatform: string;
  readonly deviceModel: string | null;
  readonly pairedIpAddress: string | null;
  readonly assetTag: string | null;
  readonly pairedAt: string;
  readonly lastSeenAt: string | null;
  readonly revokedAt: string | null;
  readonly revokedBy: string | null;
  readonly activeStaff: ActiveTerminalStaffSession | null;
}

export interface ListBranchTerminalsQuery extends Query<PosTerminalSummaryDto[]> {
  readonly branchId?: string;
  readonly brandId?: string;
}

export class ListBranchTerminalsQueryHandler
  implements QueryHandler<ListBranchTerminalsQuery, PosTerminalSummaryDto[]>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;
  private readonly tracker?: TerminalSessionTracker;

  constructor(
    readRepo: ReadRepository,
    authz: AuthorizationPolicy,
    request: RequestContext,
    tracker?: TerminalSessionTracker,
  ) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
    this.tracker = tracker;
  }

  async execute(query: ListBranchTerminalsQuery): Promise<PosTerminalSummaryDto[]> {
    const targetBranchId = query.branchId ?? this.request.branchId;
    const targetBrandId = query.brandId ?? this.request.brandId;

    if (!targetBranchId && !targetBrandId) {
      throw new DomainError('MISSING_TENANT', 'branchId or brandId is required.', 403);
    }

    if (targetBranchId) {
      const access = this.authz.assertBranchAccess(targetBranchId, 'pos:terminal:read');
      if (!access.ok) {
        throw new DomainError(access.error.code, access.error.message, 403);
      }
    } else if (targetBrandId) {
      const access = this.authz.assertBrandAccess(targetBrandId, 'pos:terminal:read');
      if (!access.ok) {
        throw new DomainError(access.error.code, access.error.message, 403);
      }
    }

    const dCols = PosTerminalDeviceTable.cols;
    const builder = sqlSelect(PosTerminalDeviceTable)
      .select([
        dCols.id,
        dCols.brandId,
        dCols.branchId,
        dCols.deviceCode,
        dCols.stationNumber,
        dCols.label,
        dCols.terminalMode,
        dCols.status,
        dCols.pairedByStaffId,
        dCols.hardwarePlatform,
        dCols.deviceModel,
        dCols.pairedIpAddress,
        dCols.assetTag,
        dCols.createdAt,
        dCols.lastSeenAt,
        dCols.revokedAt,
        dCols.revokedBy,
      ])
      .activeOnly();

    if (targetBranchId) {
      builder.whereEq(dCols.branchId, targetBranchId);
    } else if (targetBrandId) {
      builder.whereEq(dCols.brandId, targetBrandId);
    }

    const rows = await this.readRepo.findMany(builder.orderBy(dCols.createdAt, 'DESC').compile());
    const activeMap = this.tracker
      ? await this.tracker.getForDevices(rows.map((r) => r.id))
      : new Map<string, ActiveTerminalStaffSession>();

    return rows.map((r) => ({
      id: r.id,
      brandId: r.brandId,
      branchId: r.branchId,
      deviceCode: r.deviceCode,
      stationNumber: r.stationNumber,
      terminalLabel: r.label,
      terminalMode: r.terminalMode as TerminalMode,
      status: r.status as PosDeviceStatus,
      pairedByStaffId: r.pairedByStaffId,
      hardwarePlatform: r.hardwarePlatform,
      deviceModel: r.deviceModel,
      pairedIpAddress: r.pairedIpAddress,
      assetTag: r.assetTag,
      pairedAt: new Date(r.createdAt).toISOString(),
      lastSeenAt: r.lastSeenAt ? new Date(r.lastSeenAt).toISOString() : null,
      revokedAt: r.revokedAt ? new Date(r.revokedAt).toISOString() : null,
      revokedBy: r.revokedBy,
      activeStaff: r.status === 'ACTIVE' ? (activeMap.get(r.id) ?? null) : null,
    }));
  }
}
