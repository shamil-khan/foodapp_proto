import type { BrandType } from '@foodapp/db';
import { BrandAggregate } from '@/brand/domain/brand-aggregate';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface UpdateBrandSettingsCommand extends Command {
  readonly brandId?: string;
  readonly enableCustomerDiscounts?: boolean;
}

// Pure event-sourced CommandHandler emitting BrandSettingsUpdated via DomainEventCommitter
export class UpdateBrandSettingsCommandHandler
  implements CommandHandler<UpdateBrandSettingsCommand>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateBrandSettingsCommand): Promise<Result<void>> {
    const brandId = cmd.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'catalog:policy:update');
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

    const res = agg.updateSettings(
      {
        enableCustomerDiscounts: cmd.enableCustomerDiscounts,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!res.ok) return res;

    await this.committer.commit(agg);
    return ok(undefined);
  }
}
