import {
  PosTerminalDeviceTable,
  type redisClient,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type TerminalMode,
  type UnitOfWork,
} from '@foodapp/db';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { PendingPairingSessionRecord } from '@/iam/application/devices/request-device-pairing-command';
import {
  generateDeviceCode,
  generateDeviceSecretToken,
  hashDeviceSecretToken,
  normalizePairingCode,
  verifyOtpCode,
} from '@/iam/domain/device-pairing';

type RedisClientType = typeof redisClient;

export interface VerifyDevicePairingOtpCommand
  extends Command<
    Result<{
      readonly rawDeviceToken: string;
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly brandId: string;
      readonly brandHandle: string;
      readonly branchId: string;
      readonly branchName: string;
      readonly branchKey: string;
    }>
  > {
  readonly pairingSessionId?: string;
  readonly pairingCode?: string;
  readonly otpCode: string;
  readonly currentDeviceToken?: string | null;
}

export class VerifyDevicePairingOtpHandler
  implements
    CommandHandler<
      VerifyDevicePairingOtpCommand,
      Result<{
        readonly rawDeviceToken: string;
        readonly deviceId: string;
        readonly deviceCode: string;
        readonly terminalLabel: string;
        readonly terminalMode: TerminalMode;
        readonly brandId: string;
        readonly brandHandle: string;
        readonly branchId: string;
        readonly branchName: string;
        readonly branchKey: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly redis: RedisClientType;

  constructor(uow: UnitOfWork, redis: RedisClientType) {
    this.uow = uow;
    this.redis = redis;
  }

  private async ensureRedisOpen(): Promise<void> {
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
  }

  private async loadPendingSession(
    cmd: VerifyDevicePairingOtpCommand,
  ): Promise<PendingPairingSessionRecord | null> {
    await this.ensureRedisOpen();
    let sessionId = cmd.pairingSessionId ?? null;
    if (!sessionId && cmd.pairingCode) {
      sessionId = await this.redis.get(`pos:pairing:code:${normalizePairingCode(cmd.pairingCode)}`);
    }
    if (!sessionId) return null;

    const raw = await this.redis.get(`pos:pairing:session:${sessionId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PendingPairingSessionRecord;
  }

  private async deletePairingSession(session: PendingPairingSessionRecord): Promise<void> {
    await this.redis.del(`pos:pairing:session:${session.pairingSessionId}`);
    await this.redis.del(`pos:pairing:code:${session.pairingCode}`);
  }

  private async findSamePhysicalDevice(
    session: PendingPairingSessionRecord,
    currentDeviceToken?: string | null,
  ) {
    if (!currentDeviceToken || currentDeviceToken.trim().length < 16) return null;
    const currentHash = hashDeviceSecretToken(currentDeviceToken.trim());
    const dCols = PosTerminalDeviceTable.cols;
    return await this.uow.queryOne(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.deviceCode,
        ])
        .whereEq(dCols.tokenHash, currentHash)
        .whereEq(dCols.brandId, session.brandId)
        .whereEq(dCols.branchId, session.branchId)
        .whereEq(dCols.status, 'ACTIVE')
        .activeOnly()
        .compile(),
    );
  }

  async execute(cmd: VerifyDevicePairingOtpCommand): Promise<
    Result<{
      readonly rawDeviceToken: string;
      readonly deviceId: string;
      readonly deviceCode: string;
      readonly terminalLabel: string;
      readonly terminalMode: TerminalMode;
      readonly brandId: string;
      readonly brandHandle: string;
      readonly branchId: string;
      readonly branchName: string;
      readonly branchKey: string;
    }>
  > {
    const session = await this.loadPendingSession(cmd);
    if (!session) {
      return err(
        new DomainError(
          'PAIRING_SESSION_NOT_FOUND',
          'Pairing session was not found or has expired.',
          404,
        ),
      );
    }

    if (new Date(session.expiresAt) <= new Date()) {
      await this.deletePairingSession(session);
      return err(
        new DomainError(
          'PAIRING_OTP_EXPIRED',
          'Pairing OTP has expired. Request a new pairing code.',
          400,
        ),
      );
    }

    if (!verifyOtpCode(cmd.otpCode, session.otpSalt, session.otpHash)) {
      const nextAttempts = session.attemptCount + 1;
      if (nextAttempts >= session.maxAttempts) {
        await this.deletePairingSession(session);
        return err(
          new DomainError(
            'PAIRING_ATTEMPTS_EXCEEDED',
            'Maximum OTP attempts exceeded. Request a new pairing code.',
            403,
          ),
        );
      }
      const updated: PendingPairingSessionRecord = {
        ...session,
        attemptCount: nextAttempts,
      };
      await this.redis.set(
        `pos:pairing:session:${session.pairingSessionId}`,
        JSON.stringify(updated),
        {
          KEEPTTL: true,
        },
      );
      return err(new DomainError('INVALID_PAIRING_OTP', 'Invalid verification code.', 401));
    }

    const dCols = PosTerminalDeviceTable.cols;
    const sameDevice = await this.findSamePhysicalDevice(session, cmd.currentDeviceToken);

    // Enforce unique active station label per branch without hijacking another live terminal
    const branchDevices = await this.uow.queryMany(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.label,
          dCols.status,
        ])
        .whereEq(dCols.brandId, session.brandId)
        .whereEq(dCols.branchId, session.branchId)
        .activeOnly()
        .compile(),
    );

    const normalizedNewLabel = session.terminalLabel.trim().toLowerCase();
    const labelConflict = branchDevices.find(
      (dev) =>
        dev.status === 'ACTIVE' &&
        dev.id !== sameDevice?.id &&
        dev.label.trim().toLowerCase() === normalizedNewLabel,
    );
    if (labelConflict) {
      return err(
        new DomainError(
          'TERMINAL_LABEL_TAKEN',
          `An active terminal named "${session.terminalLabel}" already exists in this branch. Use a distinct station name (e.g., "Front Counter Till 2") or revoke the old terminal first.`,
          409,
        ),
      );
    }

    const rawDeviceToken = generateDeviceSecretToken();
    const tokenHash = hashDeviceSecretToken(rawDeviceToken);

    if (sameDevice) {
      await this.uow.execute(
        sqlUpdate(PosTerminalDeviceTable)
          .set({
            label: session.terminalLabel,
            tokenHash,
            terminalMode: session.terminalMode,
            pairedByStaffId: session.initiatedByStaffId,
            lastSeenAt: new Date(),
          })
          .withAuditBump(session.initiatedByStaffId)
          .whereEq(dCols.id, sameDevice.id)
          .whereNull(dCols.deletedAt)
          .compile(),
      );

      await this.deletePairingSession(session);

      return ok({
        rawDeviceToken,
        deviceId: sameDevice.id,
        deviceCode: sameDevice.deviceCode,
        terminalLabel: session.terminalLabel,
        terminalMode: session.terminalMode,
        brandId: session.brandId,
        brandHandle: session.brandHandle,
        branchId: session.branchId,
        branchName: session.branchName,
        branchKey: session.branchKey,
      });
    }

    const deviceCode = generateDeviceCode();
    const createdDevice = await this.uow.queryOne(
      sqlInsert(PosTerminalDeviceTable)
        .values({
          brandId: session.brandId,
          branchId: session.branchId,
          deviceCode,
          label: session.terminalLabel,
          terminalMode: session.terminalMode,
          tokenHash,
          status: 'ACTIVE',
          pairedByStaffId: session.initiatedByStaffId,
          lastSeenAt: new Date(),
          createdBy: session.initiatedByStaffId,
          updatedBy: session.initiatedByStaffId,
        })
        .returning([
          dCols.id,
        ])
        .compile(),
    );

    if (!createdDevice?.id) {
      throw new Error('Failed to create PosTerminalDevice');
    }

    await this.deletePairingSession(session);

    return ok({
      rawDeviceToken,
      deviceId: createdDevice.id,
      deviceCode,
      terminalLabel: session.terminalLabel,
      terminalMode: session.terminalMode,
      brandId: session.brandId,
      brandHandle: session.brandHandle,
      branchId: session.branchId,
      branchName: session.branchName,
      branchKey: session.branchKey,
    });
  }
}
