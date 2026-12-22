import type { KitchenType } from '@foodapp/db';
import {
  type RegisterBrandCommand,
  RegisterBrandCommandHandler,
} from '@/brand/application/onboarding/register-brand-command-handler';
import type { BrandLookupAdapter } from '@/brand/infrastructure/brand-lookup-adapter';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { ok, type Result } from '@/core/domain/result';

export interface CreateBrandByAdminResult {
  readonly brandId: string;
  readonly brandHandle: string;
  readonly branchId: string;
  readonly ownerStaffId: string;
}

export interface CreateBrandByAdminCommand extends Command<CreateBrandByAdminResult> {
  readonly brandName: string;
  readonly countryCode: string;
  readonly currencyCode: string;
  readonly postcodeSector: string;
  readonly handle: string;
  readonly kitchenType?: KitchenType;
  readonly isMultiBranchEnterprise?: boolean;
  readonly branchName?: string;
  readonly city: string;
  readonly streetAddress: string;
  readonly contactPersonName: string;
  readonly contactPersonPhone: string;
  readonly ownerName: string;
  readonly ownerEmail: string;
  readonly ownerPassword: string;
}

// Platform admin brand provisioning handler delegating to RegisterBrandCommandHandler
export class CreateBrandByAdminCommandHandler
  implements CommandHandler<CreateBrandByAdminCommand, CreateBrandByAdminResult>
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

  async execute(cmd: CreateBrandByAdminCommand): Promise<Result<CreateBrandByAdminResult>> {
    const permCheck = this.authz.assertPermission('platform:brands:manage');
    if (!permCheck.ok) return permCheck;

    const registerHandler = new RegisterBrandCommandHandler(
      this.committer,
      this.lookup,
      this.request,
    );
    const registerCmd: RegisterBrandCommand = {
      brandName: cmd.brandName,
      handle: cmd.handle,
      countryCode: cmd.countryCode,
      currencyCode: cmd.currencyCode,
      kitchenType: cmd.kitchenType ?? 'BRAND_BRANCH',
      isMultiBranchEnterprise: cmd.isMultiBranchEnterprise,
      branchName: cmd.branchName ?? `${cmd.brandName} (${cmd.city})`,
      city: cmd.city,
      postcodeSector: cmd.postcodeSector,
      streetAddress: cmd.streetAddress,
      contactPersonName: cmd.contactPersonName,
      contactPersonPhone: cmd.contactPersonPhone,
      ownerName: cmd.ownerName,
      ownerEmail: cmd.ownerEmail,
      ownerPassword: cmd.ownerPassword,
    };

    const result = await registerHandler.execute(registerCmd);
    if (!result.ok) return result;

    return ok({
      brandId: result.value.brandId,
      brandHandle: result.value.brandHandle,
      branchId: result.value.branchId,
      ownerStaffId: result.value.ownerStaffId,
    });
  }
}
