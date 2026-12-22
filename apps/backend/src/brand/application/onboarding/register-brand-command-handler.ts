import * as crypto from 'node:crypto';
import type { KitchenType } from '@foodapp/db';
import { slugifyKey } from '@/brand/application/onboarding/brand-command-helpers';
import { BrandAggregate } from '@/brand/domain/brand-aggregate';
import type { DropPointConfig } from '@/brand/domain/location-privacy';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface RegisterBrandResult {
  readonly brandId: string;
  readonly brandHandle: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly branchId: string;
  readonly branchKey: string;
  readonly cityKey: string;
  readonly ownerStaffId: string;
}

export interface RegisterBrandCommand extends Command<RegisterBrandResult> {
  readonly brandName: string;
  readonly handle: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly logoUrl?: string;
  readonly description?: string;
  readonly kitchenType: KitchenType;
  readonly isMultiBranchEnterprise?: boolean;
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

// CommandHandler -> BrandAggregate -> BrandRegistered -> DomainEventCommitter
export class RegisterBrandCommandHandler
  implements CommandHandler<RegisterBrandCommand, RegisterBrandResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.request = request;
  }

  async execute(cmd: RegisterBrandCommand): Promise<Result<RegisterBrandResult>> {
    const cleanHandle = slugifyKey(cmd.handle);

    // Ensure brand handle uniqueness before invoking domain factory
    if (await this.lookup.isHandleTaken(cleanHandle)) {
      return err(
        new DomainError(
          'HANDLE_TAKEN',
          `Brand handle "${cleanHandle}" is already registered.`,
          409,
        ),
      );
    }

    const brandId = crypto.randomUUID();
    const regOutcome = BrandAggregate.register(
      brandId,
      {
        brandName: cmd.brandName,
        handle: cmd.handle,
        countryCode: cmd.countryCode,
        currencyCode: cmd.currencyCode,
        logoUrl: cmd.logoUrl,
        description: cmd.description,
        kitchenType: cmd.kitchenType,
        isMultiBranchEnterprise: cmd.isMultiBranchEnterprise,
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
      countryCode: snap.countryCode,
      currencyCode: snap.currencyCode,
      branchId: outcome.branchId,
      branchKey: outcome.branchKey,
      cityKey: outcome.cityKey,
      ownerStaffId: outcome.ownerStaffId,
    });
  }
}
