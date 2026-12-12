import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandStaffTable,
  BrandTable,
  PosTerminalDeviceTable,
  type redisClient,
  StaffBranchAssignmentTable,
  sqlSelect,
  type TerminalMode,
  type UnitOfWork,
} from '@foodapp/db';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { DevicePairingOtpPort } from '@/iam/application/device-pairing-port';
import {
  generatePairingCode,
  generateSixDigitOtp,
  hashOtpCode,
  isIpInCidrList,
  resolvePosHostBrandHandle,
} from '@/iam/domain/device-pairing';
import type { RolePermissionCache } from '@/iam/infrastructure/role-permission-cache';

type RedisClientType = typeof redisClient;

const PAIRING_SESSION_TTL_MINUTES = 10;

export interface PendingPairingSessionRecord {
  readonly pairingSessionId: string;
  readonly pairingCode: string;
  readonly brandId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
  readonly initiatedByStaffId: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly otpSalt: string;
  readonly otpHash: string;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly expiresAt: string;
}

export interface RequestDevicePairingResult {
  readonly pairingSessionId: string;
  readonly pairingCode: string;
  readonly brandHandle: string;
  readonly brandName: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly maskedDestination: string;
  readonly expiresAt: string;
  readonly devOtpPreview?: string;
}

export interface RequestDevicePairingCommand extends Command<Result<RequestDevicePairingResult>> {
  readonly hostHeader?: string | null;
  readonly brandHandle?: string;
  readonly branchKey?: string;
  readonly branchId?: string;
  readonly staffIdentifier: string;
  readonly terminalLabel: string;
  readonly terminalMode?: TerminalMode;
  readonly clientIp?: string | null;
}

export class RequestDevicePairingHandler
  implements CommandHandler<RequestDevicePairingCommand, Result<RequestDevicePairingResult>>
{
  private readonly uow: UnitOfWork;
  private readonly rolePermissionCache: RolePermissionCache;
  private readonly otpPort: DevicePairingOtpPort;
  private readonly redis: RedisClientType;

  constructor(
    uow: UnitOfWork,
    rolePermissionCache: RolePermissionCache,
    otpPort: DevicePairingOtpPort,
    redis: RedisClientType,
  ) {
    this.uow = uow;
    this.rolePermissionCache = rolePermissionCache;
    this.otpPort = otpPort;
    this.redis = redis;
  }

  private async resolveBrand(cmd: RequestDevicePairingCommand) {
    const hostHandle = resolvePosHostBrandHandle(cmd.hostHeader);
    const requestedHandle = cmd.brandHandle?.trim().toLowerCase() || null;

    if (hostHandle && requestedHandle && hostHandle !== requestedHandle) {
      return {
        error: new DomainError(
          'TENANT_MISMATCH',
          'Requested brand handle does not match the POS subdomain.',
          403,
        ),
      };
    }

    const cleanHandle = hostHandle ?? requestedHandle;
    if (!cleanHandle) {
      return {
        error: new DomainError(
          'MISSING_TENANT',
          'POS subdomain (pos-{brand}.localhost) or brandHandle is required to pair a terminal.',
          400,
        ),
      };
    }

    const rCols = BrandTable.cols;
    const brand = await this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.name,
          rCols.handle,
          rCols.isActiveOverride,
        ])
        .whereEq(rCols.handle, cleanHandle)
        .activeOnly()
        .compile(),
    );

    if (!brand) {
      return {
        error: new DomainError('BRAND_NOT_FOUND', 'Restaurant brand not found.', 404),
      };
    }
    if (!brand.isActiveOverride) {
      return {
        error: new DomainError('TENANT_SUSPENDED', 'Brand account is suspended.', 403),
      };
    }
    return {
      brand,
    };
  }

  private async resolveBranch(brandId: string, cmd: RequestDevicePairingCommand) {
    const bCols = BrandBranchTable.cols;
    const branches = await this.uow.queryMany(
      sqlSelect(BrandBranchTable)
        .select([
          bCols.id,
          bCols.name,
          bCols.branchKey,
          bCols.isActive,
          bCols.allowedCidrs,
        ])
        .whereEq(bCols.brandId, brandId)
        .whereEq(bCols.isActive, true)
        .activeOnly()
        .compile(),
    );

    if (branches.length === 0) {
      return {
        error: new DomainError('BRANCH_NOT_FOUND', 'No active branches found for this brand.', 404),
      };
    }

    if (cmd.branchId) {
      const match = branches.find((b) => b.id === cmd.branchId);
      return match
        ? {
            branch: match,
          }
        : {
            error: new DomainError('BRANCH_NOT_FOUND', 'Target branch not found in brand.', 404),
          };
    }

    if (cmd.branchKey?.trim()) {
      const key = cmd.branchKey.trim().toLowerCase();
      const match = branches.find((b) => b.branchKey.toLowerCase() === key);
      return match
        ? {
            branch: match,
          }
        : {
            error: new DomainError(
              'BRANCH_NOT_FOUND',
              `Branch "${key}" not found in this brand.`,
              404,
            ),
          };
    }

    if (branches.length === 1 && branches[0]) {
      return {
        branch: branches[0],
      };
    }

    return {
      error: new DomainError(
        'BRANCH_SELECTION_REQUIRED',
        'Multiple branches exist for this brand; specify branchKey or branchId.',
        400,
      ),
    };
  }

  private async resolveAuthorizingStaff(brandId: string, branchId: string, rawIdentifier: string) {
    const clean = rawIdentifier.trim().toLowerCase();
    const sCols = BrandStaffTable.cols;
    const builder = sqlSelect(BrandStaffTable)
      .select([
        sCols.id,
        sCols.name,
        sCols.email,
        sCols.phoneNumber,
      ])
      .whereEq(sCols.brandId, brandId)
      .activeOnly();

    if (clean.includes('@')) {
      builder.whereEq(sCols.email, clean);
    } else if (/^[0-9]+$/.test(clean)) {
      builder.whereEq(sCols.staffCode, clean);
    } else {
      builder.whereEq(sCols.username, clean);
    }

    const staff = await this.uow.queryOne(builder.compile());
    if (!staff) {
      return {
        error: new DomainError(
          'PAIRING_STAFF_NOT_FOUND',
          'Staff account not found for this brand.',
          404,
        ),
      };
    }

    const aCols = StaffBranchAssignmentTable.cols;
    const assignment = await this.uow.queryOne(
      sqlSelect(StaffBranchAssignmentTable)
        .select([
          aCols.id,
        ])
        .whereEq(aCols.staffId, staff.id)
        .whereEq(aCols.branchId, branchId)
        .activeOnly()
        .compile(),
    );

    if (!assignment) {
      return {
        error: new DomainError(
          'BRANCH_FORBIDDEN',
          'Staff member is not assigned to the target branch.',
          403,
        ),
      };
    }

    const permissions = await this.rolePermissionCache.getEffectivePermissionsForStaffBranch(
      staff.id,
      branchId,
    );
    if (!permissions.includes('pos:devices:pair')) {
      return {
        error: new DomainError(
          'INSUFFICIENT_RIGHTS',
          'Staff member lacks pos:devices:pair permission for this branch.',
          403,
        ),
      };
    }

    return {
      staff,
    };
  }

  async execute(cmd: RequestDevicePairingCommand): Promise<Result<RequestDevicePairingResult>> {
    const brandRes = await this.resolveBrand(cmd);
    if (brandRes.error || !brandRes.brand) {
      return err(brandRes.error ?? new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }
    const { brand } = brandRes;

    const branchRes = await this.resolveBranch(brand.id, cmd);
    if (branchRes.error || !branchRes.branch) {
      return err(branchRes.error ?? new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }
    const { branch } = branchRes;

    if (!isIpInCidrList(cmd.clientIp, branch.allowedCidrs)) {
      return err(
        new DomainError(
          'IP_NOT_ALLOWLISTED',
          'Device IP address is not authorized by the branch IP allowlist.',
          403,
        ),
      );
    }

    const staffRes = await this.resolveAuthorizingStaff(brand.id, branch.id, cmd.staffIdentifier);
    if (staffRes.error || !staffRes.staff) {
      return err(
        staffRes.error ??
          new DomainError('PAIRING_STAFF_NOT_FOUND', 'Authorizing staff not found.', 404),
      );
    }
    const { staff } = staffRes;

    const cleanLabel = cmd.terminalLabel.trim();

    // Enforce unique active station name per branch before dispatching OTP
    const dCols = PosTerminalDeviceTable.cols;
    const branchDevices = await this.uow.queryMany(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.label,
          dCols.status,
        ])
        .whereEq(dCols.brandId, brand.id)
        .whereEq(dCols.branchId, branch.id)
        .activeOnly()
        .compile(),
    );
    const labelInUse = branchDevices.some(
      (dev) =>
        dev.status === 'ACTIVE' && dev.label.trim().toLowerCase() === cleanLabel.toLowerCase(),
    );
    if (labelInUse) {
      return err(
        new DomainError(
          'TERMINAL_LABEL_TAKEN',
          `Station name "${cleanLabel}" is already active in ${branch.name}. Choose a unique station name (e.g. "Front Counter Till 2").`,
          409,
        ),
      );
    }

    const pairingSessionId = crypto.randomUUID();
    const pairingCode = generatePairingCode();
    const otpCode = generateSixDigitOtp();
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashOtpCode(otpCode, otpSalt);
    const expiresAt = new Date(Date.now() + PAIRING_SESSION_TTL_MINUTES * 60_000).toISOString();

    const sessionRecord: PendingPairingSessionRecord = {
      pairingSessionId,
      pairingCode,
      brandId: brand.id,
      brandHandle: brand.handle,
      branchId: branch.id,
      branchName: branch.name,
      branchKey: branch.branchKey,
      initiatedByStaffId: staff.id,
      terminalLabel: cleanLabel,
      terminalMode: cmd.terminalMode ?? 'POS',
      otpSalt,
      otpHash,
      attemptCount: 0,
      maxAttempts: 5,
      expiresAt,
    };

    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
    const ttlSeconds = PAIRING_SESSION_TTL_MINUTES * 60;
    await this.redis.set(`pos:pairing:session:${pairingSessionId}`, JSON.stringify(sessionRecord), {
      EX: ttlSeconds,
    });
    await this.redis.set(`pos:pairing:code:${pairingCode}`, pairingSessionId, {
      EX: ttlSeconds,
    });

    const delivery = await this.otpPort.sendPairingOtp({
      brandId: brand.id,
      brandHandle: brand.handle,
      branchName: branch.name,
      terminalLabel: cleanLabel,
      recipientName: staff.name,
      recipientPhone: staff.phoneNumber,
      recipientEmail: staff.email,
      otpCode,
      expiresInMinutes: PAIRING_SESSION_TTL_MINUTES,
    });

    return ok({
      pairingSessionId,
      pairingCode,
      brandHandle: brand.handle,
      brandName: brand.name,
      branchId: branch.id,
      branchName: branch.name,
      maskedDestination: delivery.maskedDestination,
      expiresAt,
      devOtpPreview: delivery.devOtpPreview,
    });
  }
}
