import * as crypto from 'node:crypto';
import { BrandDiscountPresetAggregate } from '@/catalog/domain/brand-discount-preset-aggregate';
import type { DiscountPresetType } from '@/catalog/domain/catalog-events';
import type { CatalogLookupAdapter } from '@/catalog/infrastructure/catalog-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CreateBrandDiscountPresetCommand
  extends Command<{
    readonly presetId: string;
  }> {
  readonly brandId?: string;
  readonly label: string;
  readonly discountType: DiscountPresetType;
  readonly discountValue: string;
  readonly sortOrder?: number;
}

// Pure event-sourced CommandHandler emitting BrandDiscountPresetCreated via DomainEventCommitter
export class CreateBrandDiscountPresetCommandHandler
  implements
    CommandHandler<
      CreateBrandDiscountPresetCommand,
      {
        readonly presetId: string;
      }
    >
{
  private readonly committer: DomainEventCommitter;
  private readonly lookup: CatalogLookupAdapter;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    lookup: CatalogLookupAdapter,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.lookup = lookup;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateBrandDiscountPresetCommand): Promise<
    Result<{
      readonly presetId: string;
    }>
  > {
    const brandId = cmd.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId, 'catalog:policy:update');
    if (!access.ok) return access;

    if (!(await this.lookup.isCustomerDiscountsEnabled(brandId))) {
      return err(
        new DomainError(
          'CUSTOMER_DISCOUNTS_DISABLED',
          'Customer floor discounts are disabled for this brand.',
          403,
        ),
      );
    }

    const presetId = crypto.randomUUID();
    const aggRes = BrandDiscountPresetAggregate.create(
      presetId,
      {
        brandId,
        label: cmd.label,
        discountType: cmd.discountType,
        discountValue: cmd.discountValue,
        sortOrder: cmd.sortOrder,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!aggRes.ok) return aggRes;

    await this.committer.commit(aggRes.value);
    return ok({
      presetId,
    });
  }
}
