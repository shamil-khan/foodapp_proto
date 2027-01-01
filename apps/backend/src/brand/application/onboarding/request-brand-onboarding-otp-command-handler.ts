import * as crypto from 'node:crypto';
import { slugifyKey } from '@/brand/application/onboarding/brand-command-helpers';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import { type BackendEnvConfig, env } from '@/config/env';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { RedisClientType } from '@/core/di/core-tokens';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

const ONBOARDING_OTP_TTL_SECONDS = 600;
const ONBOARDING_OTP_MAX_ATTEMPTS = 3;

export interface PendingBrandOnboardingOtpRecord {
  readonly otpRequestId: string;
  readonly cleanHandle: string;
  readonly ownerEmail: string;
  readonly ownerPhone: string | null;
  readonly otpSalt: string;
  readonly otpHash: string;
  readonly attemptCount: number;
  readonly maxAttempts: number;
  readonly expiresAt: string;
}

export interface RequestBrandOnboardingOtpResult {
  readonly otpRequestId: string;
  readonly maskedDestination: string;
  readonly expiresAt: string;
  readonly devOtpPreview?: string;
}

export interface RequestBrandOnboardingOtpCommand extends Command<RequestBrandOnboardingOtpResult> {
  readonly handle: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly countryCode: string;
  readonly planId: string;
  readonly selectedGatewayCode: string;
  readonly termsAcceptedVersion: string;
  readonly referralPartnerCode?: string | null;
}

function maskDestination(email: string, phone?: string): string {
  if (phone?.trim()) {
    const clean = phone.trim().replace(/\s+/g, '');
    return clean.length > 4 ? `${clean.slice(0, 3)}****${clean.slice(-2)}` : '****';
  }
  const [local, domain] = email.trim().toLowerCase().split('@');
  if (!local || !domain) return '***@***';
  return `${local.slice(0, 2)}***@${domain}`;
}

// Validates brand handle & regional selections, stores salted OTP in Redis, and dispatches preview in dev
export class RequestBrandOnboardingOtpCommandHandler
  implements CommandHandler<RequestBrandOnboardingOtpCommand, RequestBrandOnboardingOtpResult>
{
  private readonly lookup: BrandLookupAdapter;
  private readonly redis: RedisClientType;
  private readonly config: BackendEnvConfig;

  constructor(lookup: BrandLookupAdapter, redis: RedisClientType, config: BackendEnvConfig = env) {
    this.lookup = lookup;
    this.redis = redis;
    this.config = config;
  }

  async execute(
    cmd: RequestBrandOnboardingOtpCommand,
  ): Promise<Result<RequestBrandOnboardingOtpResult>> {
    const cleanHandle = slugifyKey(cmd.handle);
    if (await this.lookup.isHandleTaken(cleanHandle)) {
      return err(
        new DomainError(
          'HANDLE_TAKEN',
          `Brand handle "${cleanHandle}" is already registered.`,
          409,
        ),
      );
    }

    const validationErr = await this.lookup.validateOnboardingSelections({
      countryCode: cmd.countryCode,
      planId: cmd.planId,
      gatewayCode: cmd.selectedGatewayCode,
      termsAcceptedVersion: cmd.termsAcceptedVersion,
      referralPartnerCode: cmd.referralPartnerCode,
      ownerEmail: cmd.ownerEmail,
    });
    if (validationErr) {
      return err(validationErr);
    }

    const otpRequestId = crypto.randomUUID();
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const otpSalt = crypto.randomBytes(16).toString('hex');
    const otpHash = crypto.createHash('sha256').update(`${otpSalt}:${otpCode}`).digest('hex');
    const expiresAt = new Date(Date.now() + ONBOARDING_OTP_TTL_SECONDS * 1000).toISOString();

    const record: PendingBrandOnboardingOtpRecord = {
      otpRequestId,
      cleanHandle,
      ownerEmail: cmd.ownerEmail.trim().toLowerCase(),
      ownerPhone: cmd.ownerPhone?.trim() || null,
      otpSalt,
      otpHash,
      attemptCount: 0,
      maxAttempts: ONBOARDING_OTP_MAX_ATTEMPTS,
      expiresAt,
    };

    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
    await this.redis.set(`brand:onboard:otp:${otpRequestId}`, JSON.stringify(record), {
      EX: ONBOARDING_OTP_TTL_SECONDS,
    });

    return ok({
      otpRequestId,
      maskedDestination: maskDestination(cmd.ownerEmail, cmd.ownerPhone),
      expiresAt,
      devOtpPreview: this.config.isDevDebug ? otpCode : undefined,
    });
  }
}
