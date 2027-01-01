import * as crypto from 'node:crypto';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { RedisClientType } from '@/core/di/core-tokens';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { TerminalMode } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import type { PendingPairingSessionRecord } from '@/iam/application/terminals/request-terminal-pairing-command-handler';
import { PosTerminalAggregate } from '@/iam/domain/pos-terminal-aggregate';
import { normalizePairingCode } from '@/iam/domain/terminal-pairing';

export interface VerifyTerminalPairingOtpResult {
  readonly rawDeviceToken: string;
  readonly deviceId: string;
  readonly deviceCode: string;
  readonly stationNumber: string;
  readonly terminalLabel: string;
  readonly terminalMode: TerminalMode;
  readonly brandId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly branchName: string;
  readonly branchKey: string;
}

export interface VerifyTerminalPairingOtpCommand extends Command<VerifyTerminalPairingOtpResult> {
  readonly pairingSessionId?: string;
  readonly pairingCode?: string;
  readonly otpCode: string;
  readonly currentDeviceToken?: string | null;
}

// CommandHandler -> PosTerminalAggregate -> PosTerminalPaired -> DomainEventCommitter
export class VerifyTerminalPairingOtpCommandHandler
  implements CommandHandler<VerifyTerminalPairingOtpCommand, VerifyTerminalPairingOtpResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly crypto: CredentialCrypto;
  private readonly redis: RedisClientType;

  constructor(
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    cryptoService: CredentialCrypto,
    redis: RedisClientType,
  ) {
    this.committer = committer;
    this.directory = directory;
    this.crypto = cryptoService;
    this.redis = redis;
  }

  private async ensureRedisOpen(): Promise<void> {
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
  }

  // Atomically pops the pairing session via redis.getDel so concurrent OTP submissions cannot race
  private async consumePendingSession(
    cmd: VerifyTerminalPairingOtpCommand,
  ): Promise<PendingPairingSessionRecord | null> {
    await this.ensureRedisOpen();
    let sessionId = cmd.pairingSessionId ?? null;
    if (!sessionId && cmd.pairingCode) {
      sessionId = await this.redis.get(`pos:pairing:code:${normalizePairingCode(cmd.pairingCode)}`);
    }
    if (!sessionId) return null;

    const raw = await this.redis.getDel(`pos:pairing:session:${sessionId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PendingPairingSessionRecord;
  }

  private async deletePairingCodeLookup(session: PendingPairingSessionRecord): Promise<void> {
    await this.redis.del(`pos:pairing:code:${session.pairingCode}`);
  }

  async execute(
    cmd: VerifyTerminalPairingOtpCommand,
  ): Promise<Result<VerifyTerminalPairingOtpResult>> {
    const session = await this.consumePendingSession(cmd);
    if (!session) {
      return err(
        new DomainError(
          'PAIRING_SESSION_NOT_FOUND',
          'Pairing session was not found or has expired.',
          404,
        ),
      );
    }

    const remainingTtlSeconds = Math.ceil(
      (new Date(session.expiresAt).getTime() - Date.now()) / 1000,
    );
    if (remainingTtlSeconds <= 0) {
      await this.deletePairingCodeLookup(session);
      return err(
        new DomainError(
          'PAIRING_OTP_EXPIRED',
          'Pairing OTP has expired. Request a new pairing code.',
          400,
        ),
      );
    }

    if (!this.crypto.verifyOtpCode(cmd.otpCode, session.otpSalt, session.otpHash)) {
      const nextAttempts = session.attemptCount + 1;
      if (nextAttempts >= session.maxAttempts) {
        await this.deletePairingCodeLookup(session);
        return err(
          new DomainError(
            'PAIRING_ATTEMPTS_EXCEEDED',
            'Maximum OTP attempts exceeded. Request a new pairing code.',
            403,
          ),
        );
      }

      // Restore session with incremented attempt counter and remaining TTL
      const updated: PendingPairingSessionRecord = {
        pairingSessionId: session.pairingSessionId,
        pairingCode: session.pairingCode,
        brandId: session.brandId,
        brandHandle: session.brandHandle,
        branchId: session.branchId,
        branchName: session.branchName,
        branchKey: session.branchKey,
        initiatedByStaffId: session.initiatedByStaffId,
        stationNumber: session.stationNumber,
        terminalLabel: session.terminalLabel,
        terminalMode: session.terminalMode,
        hardwareId: session.hardwareId,
        hardwarePlatform: session.hardwarePlatform,
        deviceModel: session.deviceModel,
        pairedIpAddress: session.pairedIpAddress,
        assetTag: session.assetTag,
        otpSalt: session.otpSalt,
        otpHash: session.otpHash,
        attemptCount: nextAttempts,
        maxAttempts: session.maxAttempts,
        expiresAt: session.expiresAt,
      };
      await this.redis.set(
        `pos:pairing:session:${session.pairingSessionId}`,
        JSON.stringify(updated),
        {
          EX: remainingTtlSeconds,
        },
      );
      return err(new DomainError('INVALID_PAIRING_OTP', 'Invalid verification code.', 401));
    }

    // OTP verified and already consumed atomically; remove secondary pairingCode index
    await this.deletePairingCodeLookup(session);

    const sameDevice = await this.directory.findSamePhysicalDevice(
      session.brandId,
      session.branchId,
      cmd.currentDeviceToken,
    );

    if (
      await this.directory.isStationNumberTaken(
        session.brandId,
        session.branchId,
        session.stationNumber,
        sameDevice?.id,
      )
    ) {
      return err(
        new DomainError(
          'STATION_NUMBER_TAKEN',
          `Station #${session.stationNumber} was claimed by another terminal before verification finished.`,
          409,
        ),
      );
    }

    if (
      await this.directory.isTerminalLabelTaken(
        session.brandId,
        session.branchId,
        session.terminalLabel,
        sameDevice?.id,
      )
    ) {
      return err(
        new DomainError(
          'TERMINAL_LABEL_TAKEN',
          `An active terminal named "${session.terminalLabel}" already exists in this branch. Use a distinct station name (e.g., "Front Counter Till 2") or revoke the old terminal first.`,
          409,
        ),
      );
    }

    const deviceId = sameDevice ? sameDevice.id : crypto.randomUUID();
    const rawDeviceToken = this.crypto.generateDeviceSecretToken();
    const tokenHash = this.crypto.hashDeviceSecretToken(rawDeviceToken);
    const deviceCode = sameDevice?.deviceCode ?? this.crypto.generateDeviceCode();
    const pairRes = PosTerminalAggregate.pair(
      deviceId,
      {
        brandId: session.brandId,
        branchId: session.branchId,
        deviceCode,
        tokenHash,
        stationNumber: session.stationNumber,
        terminalLabel: session.terminalLabel,
        terminalMode: session.terminalMode,
        pairedByStaffId: session.initiatedByStaffId,
        isRebind: Boolean(sameDevice),
        hardwareId: session.hardwareId,
        hardwarePlatform: session.hardwarePlatform,
        deviceModel: session.deviceModel,
        pairedIpAddress: session.pairedIpAddress,
        assetTag: session.assetTag,
      },
      {
        actorId: session.initiatedByStaffId,
        brandId: session.brandId,
      },
    );
    if (!pairRes.ok) return pairRes;

    // Commit PosTerminalPaired event & notify PosTerminalPairedEventHandler
    await this.committer.commit(pairRes.value);

    const snap = pairRes.value.snapshot;
    return ok({
      rawDeviceToken,
      deviceId: snap.id,
      deviceCode: snap.deviceCode,
      stationNumber: snap.stationNumber,
      terminalLabel: snap.terminalLabel,
      terminalMode: snap.terminalMode,
      brandId: snap.brandId,
      brandHandle: session.brandHandle,
      branchId: snap.branchId,
      branchName: session.branchName,
      branchKey: session.branchKey,
    });
  }
}
