import * as crypto from 'node:crypto';
import type { CatalogSelectionMode } from '@foodapp/db';
import { slugifyKey } from '@/brand/application/onboarding/brand-command-helpers';
import { BranchAggregate } from '@/brand/domain/branch-aggregate';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CreateBrandBranchResult {
  readonly branchId: string;
  readonly cityKey: string;
  readonly branchKey: string;
}

export interface CreateBrandBranchCommand extends Command<CreateBrandBranchResult> {
  readonly brandId: string;
  readonly name: string;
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
  readonly catalogSelectionMode?: CatalogSelectionMode;
}

// CommandHandler -> BranchAggregate -> BranchCreated -> DomainEventCommitter
export class CreateBrandBranchCommandHandler
  implements CommandHandler<CreateBrandBranchCommand, CreateBrandBranchResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: BrandLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: BrandLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateBrandBranchCommand): Promise<Result<CreateBrandBranchResult>> {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'brand:branch:create');
    if (!access.ok) return access;

    // TODO(subscription-adr): Enforce active subscription maxBranches and multi-branch plan
    // entitlement here before permitting creation of an additional branch.

    const cityKey = slugifyKey(cmd.city);
    const branchKey = slugifyKey(cmd.branchKey ?? cmd.name);

    // Reject duplicate branch slug within the same brand and city
    if (await this.lookup.isBranchSlugTaken(cmd.brandId, cityKey, branchKey)) {
      return err(
        new DomainError(
          'BRANCH_EXISTS',
          `Branch "${branchKey}" already exists in city "${cityKey}".`,
          409,
        ),
      );
    }

    const brand = await this.lookup.findBrandById(cmd.brandId);
    if (!brand) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }
    if (brand.brandType !== 'MULTI_BRANCH') {
      return err(
        new DomainError(
          'MULTI_BRANCH_REQUIRED',
          'Only MULTI_BRANCH brands can create additional branches.',
          403,
        ),
      );
    }

    const branchId = crypto.randomUUID();

    const aggRes = BranchAggregate.create(
      branchId,
      {
        brandId: cmd.brandId,
        brandName: brand.name,
        countryCode: brand.countryCode,
        currencyCode: brand.currencyCode,
        name: cmd.name,
        branchKey: cmd.branchKey,
        city: cmd.city,
        county: cmd.county,
        servesOnline: cmd.servesOnline,
        brandType: brand.brandType,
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
        catalogSelectionMode: cmd.catalogSelectionMode,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId: cmd.brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);

    return ok({
      branchId: aggRes.value.id,
      cityKey: aggRes.value.snapshot.cityKey,
      branchKey: aggRes.value.snapshot.branchKey,
    });
  }
}
