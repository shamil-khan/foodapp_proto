import * as crypto from 'node:crypto';
import type { BrandType } from '@foodapp/db';
import { slugifyKey } from '@/brand/application/onboarding/brand-command-helpers';
import type { PendingBrandOnboardingOtpRecord } from '@/brand/application/onboarding/request-brand-onboarding-otp-command-handler';
import { BrandAggregate } from '@/brand/domain/brand-aggregate';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import { type BackendEnvConfig, env } from '@/config/env';
import type { RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import type { RedisClientType } from '@/core/di/core-tokens';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BillingCycle } from '@/core/domain/shared-types';

export interface RegisterBrandResult {
  readonly brandId: string;
  readonly brandHandle: string;
  readonly brandType: BrandType;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchKey: string;
  readonly cityKey: string;
  readonly ownerStaffId: string;
}

export interface RegisterBrandCommand extends Command<RegisterBrandResult> {
  readonly otpRequestId?: string;
  readonly otpCode?: string;
  readonly skipOtpForAdmin?: boolean;
  readonly brandName: string;
  readonly handle: string;
  readonly brandType: BrandType;
  readonly legalEntityName?: string | null;
  readonly companyRegistrationNumber?: string | null;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly logoUrl?: string;
  readonly description?: string;
  readonly enableCustomerDiscounts?: boolean;
  readonly isVatRegistered?: boolean;
  readonly vatNumber?: string | null;
  readonly billingEmail?: string;
  readonly referralPartnerCode?: string | null;
  readonly selectedGatewayCode: string;
  readonly payoutAccountId?: string | null;
  readonly planId: string;
  readonly billingCycle: BillingCycle;
  readonly addonModuleKeys?: readonly string[];
  readonly paymentMethodToken?: string | null;
  readonly termsAcceptedVersion: string;
  readonly acceptedIp?: string;
  readonly acceptedUserAgent?: string | null;
  readonly branchName: string;
  readonly branchKey?: string;
  readonly city: string;
  readonly county?: string;
  readonly servesOnline?: boolean;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly areaLocality?: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly contactPersonName: string;
  readonly contactPersonPhone: string;
  readonly contactPersonEmail?: string;
  readonly supportsDineIn?: boolean;
  readonly supportsTakeaway?: boolean;
  readonly supportsPlatformDelivery?: boolean;
  readonly dropPointConfig?: DropPointConfig | null;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPhone?: string;
  readonly ownerPassword: string;
}

// Generates a silent per-brand RSA-2048 recovery keypair with AES-256-GCM encrypted private key
function generateSilentPerBrandRecoveryKeypair(authSecret: string): {
  readonly recoveryPublicKey: string;
  readonly recoveryPrivateKeyEncrypted: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem',
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem',
    },
  });
  const iv = crypto.randomBytes(12);
  const key = crypto.createHash('sha256').update(authSecret).digest();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(privateKey, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    recoveryPublicKey: publicKey,
    recoveryPrivateKeyEncrypted: `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`,
  };
}

// Verifies onboarding OTP, validates legal agreement & regional selections, and commits BrandRegistered
export class RegisterBrandCommandHandler
  implements CommandHandler<RegisterBrandCommand, RegisterBrandResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly redis: RedisClientType;
  private readonly request: RequestContext;
  private readonly config: BackendEnvConfig;

  constructor(
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    redis: RedisClientType,
    request: RequestContext,
    config: BackendEnvConfig = env,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.redis = redis;
    this.request = request;
    this.config = config;
  }

  private async verifyAndConsumeOtp(
    cmd: RegisterBrandCommand,
    cleanHandle: string,
  ): Promise<Result<void>> {
    if (cmd.skipOtpForAdmin && this.request.actorSource === 'PLATFORM_STAFF') {
      return ok(undefined);
    }
    if (!cmd.otpRequestId || !cmd.otpCode) {
      return err(
        new DomainError(
          'OTP_VERIFICATION_REQUIRED',
          'Contact OTP verification is required before completing registration.',
          400,
        ),
      );
    }
    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
    const key = `brand:onboard:otp:${cmd.otpRequestId}`;
    const raw = await this.redis.get(key);
    if (!raw) {
      return err(
        new DomainError('INVALID_OR_EXPIRED_OTP', 'Onboarding OTP was not found or expired.', 400),
      );
    }
    const pending = JSON.parse(raw) as PendingBrandOnboardingOtpRecord;
    const actualDigest = crypto
      .createHash('sha256')
      .update(`${pending.otpSalt}:${cmd.otpCode.trim()}`)
      .digest('hex');
    const isMatch =
      pending.cleanHandle === cleanHandle &&
      pending.ownerEmail === cmd.ownerEmail.trim().toLowerCase() &&
      actualDigest.length === pending.otpHash.length &&
      crypto.timingSafeEqual(Buffer.from(actualDigest, 'hex'), Buffer.from(pending.otpHash, 'hex'));

    if (!isMatch) {
      const nextAttempts = pending.attemptCount + 1;
      const ttl = Math.ceil((new Date(pending.expiresAt).getTime() - Date.now()) / 1000);
      if (nextAttempts >= pending.maxAttempts || ttl <= 0) {
        await this.redis.del(key);
        return err(
          new DomainError(
            'OTP_MAX_ATTEMPTS_EXCEEDED',
            'Maximum verification attempts exceeded. Please request a new onboarding OTP.',
            403,
          ),
        );
      }

      const updated: PendingBrandOnboardingOtpRecord = {
        otpRequestId: pending.otpRequestId,
        cleanHandle: pending.cleanHandle,
        ownerEmail: pending.ownerEmail,
        ownerPhone: pending.ownerPhone,
        otpSalt: pending.otpSalt,
        otpHash: pending.otpHash,
        attemptCount: nextAttempts,
        maxAttempts: pending.maxAttempts,
        expiresAt: pending.expiresAt,
      };
      await this.redis.set(key, JSON.stringify(updated), {
        EX: ttl,
      });
      return err(new DomainError('INVALID_OR_EXPIRED_OTP', 'Invalid onboarding OTP code.', 401));
    }

    await this.redis.del(key);
    return ok(undefined);
  }

  async execute(cmd: RegisterBrandCommand): Promise<Result<RegisterBrandResult>> {
    const cleanHandle = slugifyKey(cmd.handle);

    const otpCheck = await this.verifyAndConsumeOtp(cmd, cleanHandle);
    if (!otpCheck.ok) return otpCheck;

    if (await this.lookup.isHandleTaken(cleanHandle)) {
      return err(
        new DomainError(
          'HANDLE_TAKEN',
          `Brand handle "${cleanHandle}" is already registered.`,
          409,
        ),
      );
    }

    const agreement = await this.lookup.findActiveLegalAgreement(
      cmd.countryCode,
      cmd.termsAcceptedVersion,
    );
    if (!agreement) {
      return err(
        new DomainError(
          'INVALID_LEGAL_AGREEMENT',
          'Selected regional legal agreement version is invalid or inactive.',
          400,
        ),
      );
    }

    const validationErr = await this.lookup.validateOnboardingSelections({
      countryCode: cmd.countryCode,
      brandType: cmd.brandType,
      planId: cmd.planId,
      addonModuleKeys: cmd.addonModuleKeys,
      gatewayCode: cmd.selectedGatewayCode,
      termsAcceptedVersion: cmd.termsAcceptedVersion,
      referralPartnerCode: cmd.referralPartnerCode,
      ownerEmail: cmd.ownerEmail,
    });
    if (validationErr) return err(validationErr);

    const brandId = crypto.randomUUID();
    const keys = generateSilentPerBrandRecoveryKeypair(this.config.authSecret);

    const regOutcome = BrandAggregate.register(
      brandId,
      {
        brandName: cmd.brandName,
        handle: cmd.handle,
        brandType: cmd.brandType,
        legalEntityName: cmd.legalEntityName,
        companyRegistrationNumber: cmd.companyRegistrationNumber,
        countryCode: cmd.countryCode,
        currencyCode: cmd.currencyCode,
        logoUrl: cmd.logoUrl,
        description: cmd.description,
        enableCustomerDiscounts: cmd.enableCustomerDiscounts,
        isVatRegistered: cmd.isVatRegistered,
        vatNumber: cmd.vatNumber,
        billingEmail: cmd.billingEmail,
        referralPartnerCode: cmd.referralPartnerCode,
        selectedGatewayCode: cmd.selectedGatewayCode,
        payoutAccountId: cmd.payoutAccountId,
        planId: cmd.planId,
        billingCycle: cmd.billingCycle,
        addonModuleKeys: cmd.addonModuleKeys,
        paymentMethodToken: cmd.paymentMethodToken,
        agreementId: agreement.id,
        termsAcceptedVersion: agreement.version,
        acceptedIp: cmd.acceptedIp ?? '127.0.0.1',
        acceptedUserAgent: cmd.acceptedUserAgent,
        recoveryPublicKey: keys.recoveryPublicKey,
        recoveryPrivateKeyEncrypted: keys.recoveryPrivateKeyEncrypted,
        branchName: cmd.branchName,
        branchKey: cmd.branchKey,
        city: cmd.city,
        county: cmd.county,
        servesOnline: cmd.servesOnline,
        postcodeSector: cmd.postcodeSector,
        streetAddress: cmd.streetAddress,
        areaLocality: cmd.areaLocality,
        latitude: cmd.latitude,
        longitude: cmd.longitude,
        contactPersonName: cmd.contactPersonName,
        contactPersonPhone: cmd.contactPersonPhone,
        contactPersonEmail: cmd.contactPersonEmail,
        supportsDineIn: cmd.supportsDineIn,
        supportsTakeaway: cmd.supportsTakeaway,
        supportsPlatformDelivery: cmd.supportsPlatformDelivery,
        dropPointConfig: cmd.dropPointConfig,
        ownerName: cmd.ownerName,
        ownerEmail: cmd.ownerEmail,
        ownerPhone: cmd.ownerPhone,
        ownerPassword: cmd.ownerPassword,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!regOutcome.ok) return regOutcome;

    const outcome = regOutcome.value;
    await this.committer.commit(outcome.aggregate);

    const snap = outcome.aggregate.snapshot;
    return ok({
      brandId: snap.id,
      brandHandle: snap.handle,
      brandType: snap.brandType,
      countryCode: snap.countryCode,
      currencyCode: snap.currencyCode,
      branchId: outcome.branchId,
      branchKey: outcome.branchKey,
      cityKey: outcome.cityKey,
      ownerStaffId: outcome.ownerStaffId,
    });
  }
}
