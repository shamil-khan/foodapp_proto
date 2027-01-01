import * as crypto from 'node:crypto';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { RedisClientType } from '@/core/di/core-tokens';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { TerminalMode } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { EffectivePermissionStore } from '@/iam/application/contracts/effective-permission-store';
import type { PairingOtpSender } from '@/iam/application/contracts/pairing-otp-sender';
import {
  findLowestAvailableStationNumber,
  isIpInCidrList,
  resolvePosHostBrandHandle,
  validateFourDigitStationNumber,
} from '@/iam/domain/terminal-pairing';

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
  readonly stationNumber: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly hardwareId: string;
  readonly hardwarePlatform: string;
  readonly deviceModel: string | null;
  readonly pairedIpAddress: string | null;
  readonly assetTag: string | null;
  readonly otpSalt: string;
  readonly otpHash: string;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly expiresAt: string;
}

export interface RequestTerminalPairingResult {
  readonly pairingSessionId: string;
  readonly pairingCode: string;
  readonly stationNumber: string;
  readonly brandHandle: string;
  readonly brandName: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly maskedDestination: string;
  readonly expiresAt: string;
  readonly devOtpPreview?: string;
}

export interface RequestTerminalPairingCommand extends Command<RequestTerminalPairingResult> {
  readonly hostHeader?: string | null;
  readonly brandHandle?: string;
  readonly branchKey?: string;
  readonly branchId?: string;
  readonly staffIdentifier: string;
  readonly stationNumber?: string;
  readonly terminalLabel: string;
  readonly terminalMode?: TerminalMode;
  readonly hardwareId?: string;
  readonly hardwarePlatform?: string;
  readonly deviceModel?: string | null;
  readonly assetTag?: string | null;
  readonly clientIp?: string | null;
}

// Validates tenant/branch/staff pairing authority, creates Redis OTP session, and dispatches pairing OTP
export class RequestTerminalPairingCommandHandler
  implements CommandHandler<RequestTerminalPairingCommand, RequestTerminalPairingResult>
{
  private readonly directory: BrandDirectory;
  private readonly store: EffectivePermissionStore;
  private readonly otpSender: PairingOtpSender;
  private readonly crypto: CredentialCrypto;
  private readonly redis: RedisClientType;

  constructor(
    directory: BrandDirectory,
    store: EffectivePermissionStore,
    otpSender: PairingOtpSender,
    cryptoService: CredentialCrypto,
    redis: RedisClientType,
  ) {
    this.directory = directory;
    this.store = store;
    this.otpSender = otpSender;
    this.crypto = cryptoService;
    this.redis = redis;
  }

  // Resolves target brand from POS host subdomain or explicit brandHandle
  private async resolveBrand(cmd: RequestTerminalPairingCommand) {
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

    const brand = await this.directory.findBrandByHandleForPairing(cleanHandle);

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

  // Resolves target active branch by ID, slug key, or single-branch default
  private async resolveBranch(brandId: string, cmd: RequestTerminalPairingCommand) {
    const branches = await this.directory.listActiveBranchesForPairing(brandId);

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

  // Verifies authorizing staff exists, is assigned to the branch, and holds pos:devices:pair
  private async resolveAuthorizingStaff(brandId: string, branchId: string, rawIdentifier: string) {
    const staff = await this.directory.findStaffForPairing(brandId, rawIdentifier);
    if (!staff) {
      return {
        error: new DomainError(
          'PAIRING_STAFF_NOT_FOUND',
          'Staff account not found for this brand.',
          404,
        ),
      };
    }

    const isAssigned = await this.directory.isStaffAssignedToBranch(staff.id, branchId);
    if (!isAssigned) {
      return {
        error: new DomainError(
          'BRANCH_FORBIDDEN',
          'Staff member is not assigned to the target branch.',
          403,
        ),
      };
    }

    const permissions = await this.store.getEffectivePermissionsForStaffBranch(staff.id, branchId);
    if (!permissions.includes('pos:terminal:pair')) {
      return {
        error: new DomainError(
          'INSUFFICIENT_RIGHTS',
          'Staff member lacks pos:terminal:pair permission for this branch.',
          403,
        ),
      };
    }

    return {
      staff,
    };
  }

  // Validates explicit 4-digit station number or auto-allocates lowest available station in branch
  private async resolveStationNumber(
    brandId: string,
    branchId: string,
    branchName: string,
    requestedStation?: string,
  ): Promise<Result<string>> {
    const activeStations = await this.directory.listActiveStationNumbers(brandId, branchId);
    const lowestAvailable = findLowestAvailableStationNumber(activeStations);
    if (!requestedStation || requestedStation.trim().length === 0) {
      return ok(lowestAvailable);
    }

    const stationRes = validateFourDigitStationNumber(requestedStation);
    if (!stationRes.ok) return stationRes;

    if (activeStations.includes(stationRes.value)) {
      return err(
        new DomainError(
          'STATION_NUMBER_TAKEN',
          `Station #${stationRes.value} is already active in ${branchName}. Choose another 4-digit number or leave blank for #${lowestAvailable}.`,
          409,
        ),
      );
    }

    return ok(stationRes.value);
  }

  async execute(cmd: RequestTerminalPairingCommand): Promise<Result<RequestTerminalPairingResult>> {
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
    const stationRes = await this.resolveStationNumber(
      brand.id,
      branch.id,
      branch.name,
      cmd.stationNumber,
    );
    if (!stationRes.ok) return stationRes;
    const resolvedStationNumber = stationRes.value;

    // Enforce unique active station name per branch before dispatching OTP
    if (await this.directory.isTerminalLabelTaken(brand.id, branch.id, cleanLabel)) {
      return err(
        new DomainError(
          'TERMINAL_LABEL_TAKEN',
          `Station name "${cleanLabel}" is already active in ${branch.name}. Choose a unique station name (e.g. "Front Counter Till 2").`,
          409,
        ),
      );
    }

    return ok(
      await this.createAndDispatchSession({
        brand,
        branch,
        staff,
        stationNumber: resolvedStationNumber,
        cleanLabel,
        cmd,
      }),
    );
  }

  // Persists the pending pairing session in Redis and dispatches the 6-digit OTP to the manager
  private async createAndDispatchSession(params: {
    readonly brand: {
      readonly id: string;
      readonly name: string;
      readonly handle: string;
    };
    readonly branch: {
      readonly id: string;
      readonly name: string;
      readonly branchKey: string;
    };
    readonly staff: {
      readonly id: string;
      readonly name: string;
      readonly email: string | null;
      readonly phoneNumber: string | null;
    };
    readonly stationNumber: string;
    readonly cleanLabel: string;
    readonly cmd: RequestTerminalPairingCommand;
  }): Promise<RequestTerminalPairingResult> {
    const pairingSessionId = crypto.randomUUID();
    const pairingCode = this.crypto.generatePairingCode();
    const otpCode = this.crypto.generateSixDigitOtp();
    const otpSalt = this.crypto.generateOtpSalt();
    const otpHash = this.crypto.hashOtpCode(otpCode, otpSalt);
    const expiresAt = new Date(Date.now() + PAIRING_SESSION_TTL_MINUTES * 60_000).toISOString();

    const sessionRecord: PendingPairingSessionRecord = {
      pairingSessionId,
      pairingCode,
      brandId: params.brand.id,
      brandHandle: params.brand.handle,
      branchId: params.branch.id,
      branchName: params.branch.name,
      branchKey: params.branch.branchKey,
      initiatedByStaffId: params.staff.id,
      stationNumber: params.stationNumber,
      terminalLabel: params.cleanLabel,
      terminalMode: params.cmd.terminalMode ?? 'POS',
      hardwareId: params.cmd.hardwareId?.trim() || `web-${pairingSessionId}`,
      hardwarePlatform: params.cmd.hardwarePlatform?.trim().toUpperCase() || 'WEB',
      deviceModel: params.cmd.deviceModel?.trim() || null,
      pairedIpAddress: params.cmd.clientIp?.trim() || null,
      assetTag: params.cmd.assetTag?.trim() || null,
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

    const delivery = await this.otpSender.sendPairingOtp({
      brandId: params.brand.id,
      brandHandle: params.brand.handle,
      branchName: params.branch.name,
      terminalLabel: params.cleanLabel,
      recipientName: params.staff.name,
      recipientPhone: params.staff.phoneNumber,
      recipientEmail: params.staff.email,
      otpCode,
      expiresInMinutes: PAIRING_SESSION_TTL_MINUTES,
    });

    return {
      pairingSessionId,
      pairingCode,
      stationNumber: params.stationNumber,
      brandHandle: params.brand.handle,
      brandName: params.brand.name,
      branchId: params.branch.id,
      branchName: params.branch.name,
      maskedDestination: delivery.maskedDestination,
      expiresAt,
      devOtpPreview: delivery.devOtpPreview,
    };
  }
}
