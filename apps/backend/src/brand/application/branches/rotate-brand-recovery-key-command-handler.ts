import * as crypto from 'node:crypto';
import type { BrandType } from '@foodapp/db';
import { BrandAggregate } from '@/brand/domain/brand-aggregate';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import { type BackendEnvConfig, env } from '@/config/env';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface RotateBrandRecoveryKeyResult {
  readonly brandId: string;
  readonly recoveryPublicKey: string;
  readonly recoveryKeyVersion: number;
}

export interface RotateBrandRecoveryKeyCommand extends Command<RotateBrandRecoveryKeyResult> {
  readonly brandId?: string;
  readonly auditReason: string;
}

function generateRotatedKeypair(authSecret: string): {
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

// Pure event-sourced CommandHandler emitting BrandRecoveryKeyRotated via DomainEventCommitter
export class RotateBrandRecoveryKeyCommandHandler
  implements CommandHandler<RotateBrandRecoveryKeyCommand, RotateBrandRecoveryKeyResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;
  private readonly config: BackendEnvConfig;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
    config: BackendEnvConfig = env,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
    this.config = config;
  }

  async execute(cmd: RotateBrandRecoveryKeyCommand): Promise<Result<RotateBrandRecoveryKeyResult>> {
    const brandId = cmd.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'pos:recovery:rotate-key');
    if (!access.ok) return access;

    const brandRow = await this.lookup.findBrandById(brandId);
    if (!brandRow) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }

    let agg = await this.rehydrator.rehydrate(brandId, BrandAggregate.empty);
    if (!agg) {
      const anchors = await this.lookup.findBrandIdentityAnchorIds(brandId);
      agg = BrandAggregate.fromSnapshot(brandId, {
        id: brandRow.id,
        name: brandRow.name,
        handle: brandRow.handle,
        brandType: brandRow.brandType as BrandType,
        legalEntityName: brandRow.legalEntityName,
        companyRegistrationNumber: brandRow.companyRegistrationNumber,
        countryCode: brandRow.countryCode,
        currencyCode: brandRow.currencyCode,
        logoUrl: brandRow.logoUrl,
        description: brandRow.description,
        enableCustomerDiscounts: brandRow.enableCustomerDiscounts,
        isVatRegistered: brandRow.isVatRegistered,
        vatNumber: brandRow.vatNumber,
        billingEmail: brandRow.billingEmail,
        referralPartnerCode: brandRow.referralPartnerCode,
        selectedGatewayCode: brandRow.selectedGatewayCode,
        payoutAccountId: brandRow.payoutAccountId,
        isActiveOverride: brandRow.isActiveOverride,
        isPayoutHeld: brandRow.isPayoutHeld,
        recoveryPublicKey: brandRow.recoveryPublicKey,
        recoveryKeyVersion: brandRow.recoveryKeyVersion,
        initialBranchId: anchors.initialBranchId,
        ownerStaffId: anchors.ownerStaffId,
      });
    }

    const keys = generateRotatedKeypair(this.config.authSecret);
    const rotRes = agg.rotateRecoveryKey(
      {
        recoveryPublicKey: keys.recoveryPublicKey,
        recoveryPrivateKeyEncrypted: keys.recoveryPrivateKeyEncrypted,
        auditReason: cmd.auditReason,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!rotRes.ok) return rotRes;

    await this.committer.commit(agg);
    return ok({
      brandId: agg.snapshot.id,
      recoveryPublicKey: agg.snapshot.recoveryPublicKey,
      recoveryKeyVersion: agg.snapshot.recoveryKeyVersion,
    });
  }
}
