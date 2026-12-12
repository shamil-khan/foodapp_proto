import {
  BrandBranchTable,
  BrandTable,
  DeviceProvisioningRequestTable,
  type DeviceProvisioningStatus,
  PosTerminalDeviceTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type TerminalMode,
  type UnitOfWork,
} from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler, Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';
import {
  generateDeviceCode,
  generateDeviceSecretToken,
  hashDeviceSecretToken,
} from '@/iam/domain/device-pairing';

export interface CreateDeviceProvisioningRequestCommand
  extends Command<
    Result<{
      readonly requestId: string;
      readonly status: DeviceProvisioningStatus;
    }>
  > {
  readonly brandId?: string;
  readonly branchId: string;
  readonly quantity?: number;
  readonly terminalMode?: TerminalMode;
  readonly hardwareNotes?: string | null;
  readonly shippingAddress: string;
}

/**
 * Allows a branch/brand manager with `pos:devices:pair` to request pre-configured
 * POS, KDS, or Kiosk hardware from platform operations.
 */
export class CreateDeviceProvisioningRequestHandler
  implements
    CommandHandler<
      CreateDeviceProvisioningRequestCommand,
      Result<{
        readonly requestId: string;
        readonly status: DeviceProvisioningStatus;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, authz: AuthorizationPolicy, request: RequestContext) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateDeviceProvisioningRequestCommand): Promise<
    Result<{
      readonly requestId: string;
      readonly status: DeviceProvisioningStatus;
    }>
  > {
    const bCols = BrandBranchTable.cols;
    const branch = await this.uow.queryOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.brandId,
        ])
        .whereEq(bCols.id, cmd.branchId)
        .activeOnly()
        .compile(),
    );
    if (!branch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Target branch not found.', 404));
    }

    const brandId = cmd.brandId ?? branch.brandId;
    if (branch.brandId !== brandId) {
      return err(
        new DomainError('BRANCH_FORBIDDEN', 'Branch does not belong to target brand.', 403),
      );
    }

    const access = this.authz.assertBranchAccess(branch.id, 'pos:devices:pair');
    if (!access.ok) return access;

    const pCols = DeviceProvisioningRequestTable.cols;
    const created = await this.uow.queryOne(
      sqlInsert(DeviceProvisioningRequestTable)
        .values({
          brandId,
          branchId: branch.id,
          requestedByStaffId: this.request.actorId,
          quantity: Math.max(1, Math.min(25, cmd.quantity ?? 1)),
          terminalMode: cmd.terminalMode ?? 'POS',
          hardwareNotes: cmd.hardwareNotes?.trim() || null,
          shippingAddress: cmd.shippingAddress.trim(),
          status: 'REQUESTED',
          createdBy: this.request.actorId,
          updatedBy: this.request.actorId,
        })
        .returning([
          pCols.id,
          pCols.status,
        ])
        .compile(),
    );

    if (!created?.id) {
      throw new Error('Failed to create DeviceProvisioningRequest');
    }

    return ok({
      requestId: created.id,
      status: created.status as DeviceProvisioningStatus,
    });
  }
}

export interface ProvisionedTerminalCredentialDto {
  readonly deviceId: string;
  readonly deviceCode: string;
  readonly rawDeviceToken: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
}

export interface FulfillDeviceProvisioningResult {
  readonly requestId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly devices: readonly ProvisionedTerminalCredentialDto[];
}

export interface FulfillDeviceProvisioningRequestCommand
  extends Command<Result<FulfillDeviceProvisioningResult>> {
  readonly provisioningRequestId: string;
  readonly labelPrefix?: string;
}

/**
 * Allows a platform admin with `platform:devices:provision` to fulfill a hardware
 * provisioning request by minting `PRE_PROVISIONED` terminal devices and one-time tokens.
 */
export class FulfillDeviceProvisioningRequestHandler
  implements
    CommandHandler<FulfillDeviceProvisioningRequestCommand, Result<FulfillDeviceProvisioningResult>>
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, authz: AuthorizationPolicy, request: RequestContext) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
  }

  async execute(
    cmd: FulfillDeviceProvisioningRequestCommand,
  ): Promise<Result<FulfillDeviceProvisioningResult>> {
    const permCheck = this.authz.assertPermission('platform:devices:provision');
    if (!permCheck.ok) return permCheck;

    const pCols = DeviceProvisioningRequestTable.cols;
    const reqRow = await this.uow.queryOne(
      sqlSelect(DeviceProvisioningRequestTable)
        .whereEq(pCols.id, cmd.provisioningRequestId)
        .activeOnly()
        .compile(),
    );

    if (!reqRow) {
      return err(
        new DomainError('PROVISIONING_REQUEST_NOT_FOUND', 'Provisioning request not found.', 404),
      );
    }

    if (reqRow.status !== 'REQUESTED') {
      return err(
        new DomainError(
          'INVALID_PROVISIONING_STATUS',
          `Cannot fulfill provisioning request in status ${reqRow.status}.`,
          409,
        ),
      );
    }

    const rCols = BrandTable.cols;
    const brand = await this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.handle,
        ])
        .whereEq(rCols.id, reqRow.brandId)
        .activeOnly()
        .compile(),
    );

    const bCols = BrandBranchTable.cols;
    const branch = await this.uow.queryOne(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
        ])
        .whereEq(bCols.id, reqRow.branchId)
        .activeOnly()
        .compile(),
    );

    if (!brand || !branch) {
      return err(new DomainError('TENANT_NOT_FOUND', 'Brand or branch not found.', 404));
    }

    const count = Math.max(1, Math.min(25, reqRow.quantity));
    const mode = reqRow.terminalMode as TerminalMode;
    const prefix = cmd.labelPrefix?.trim() || `${branch.name} ${mode}`;
    const dCols = PosTerminalDeviceTable.cols;

    const provisioned = await this.uow.transaction(async (tx) => {
      const createdList: ProvisionedTerminalCredentialDto[] = [];

      for (let i = 1; i <= count; i += 1) {
        const rawDeviceToken = generateDeviceSecretToken();
        const tokenHash = hashDeviceSecretToken(rawDeviceToken);
        const deviceCode = generateDeviceCode();
        const terminalLabel = count === 1 ? prefix : `${prefix} #${i}`;

        const createdDevice = await tx.queryOne(
          sqlInsert(PosTerminalDeviceTable)
            .values({
              brandId: brand.id,
              branchId: branch.id,
              deviceCode,
              label: terminalLabel,
              terminalMode: mode,
              tokenHash,
              status: 'PRE_PROVISIONED',
              pairedByStaffId: reqRow.requestedByStaffId,
              createdBy: this.request.actorId,
              updatedBy: this.request.actorId,
            })
            .returning([
              dCols.id,
            ])
            .compile(),
        );
        if (!createdDevice?.id) {
          throw new Error('Failed to create pre-provisioned PosTerminalDevice');
        }

        createdList.push({
          deviceId: createdDevice.id,
          deviceCode,
          rawDeviceToken,
          terminalLabel,
          terminalMode: mode,
        });
      }

      await tx.execute(
        sqlUpdate(DeviceProvisioningRequestTable)
          .set({
            status: 'PRE_PROVISIONED',
            fulfilledByPlatformUserId: this.request.actorId,
          })
          .withAuditBump(this.request.actorId)
          .whereEq(pCols.id, reqRow.id)
          .whereNull(pCols.deletedAt)
          .compile(),
      );

      return createdList;
    });

    return ok({
      requestId: reqRow.id,
      brandHandle: brand.handle,
      branchId: branch.id,
      branchName: branch.name,
      devices: provisioned,
    });
  }
}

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

/**
 * Lists hardware provisioning requests for the active brand (or across all brands
 * when invoked by a platform administrator).
 */
export class ListDeviceProvisioningRequestsHandler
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
