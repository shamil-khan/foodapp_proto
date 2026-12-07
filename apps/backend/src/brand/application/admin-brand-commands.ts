import { BrandTable, type KitchenType, sqlUpdate, type UnitOfWork } from '@foodapp/db';
import {
  type RegisterBrandCommand,
  RegisterBrandHandler,
} from '@/brand/application/brand-commands';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface CreateBrandByAdminCommand
  extends Command<
    Result<{
      brandId: string;
      brandHandle: string;
      branchId: string;
      ownerStaffId: string;
    }>
  > {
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

/**
 * Platform Administrator command to provision a brand directly on behalf of a merchant.
 * Delegates to RegisterBrandHandler so the all-or-nothing onboarding saga executes identically.
 */
export class CreateBrandByAdminHandler
  implements
    CommandHandler<
      CreateBrandByAdminCommand,
      Result<{
        brandId: string;
        brandHandle: string;
        branchId: string;
        ownerStaffId: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    eventBus: EventBus,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateBrandByAdminCommand): Promise<
    Result<{
      brandId: string;
      brandHandle: string;
      branchId: string;
      ownerStaffId: string;
    }>
  > {
    const permCheck = this.authz.assertPermission('platform:brands:manage');
    if (!permCheck.ok) return permCheck;

    const registerHandler = new RegisterBrandHandler(this.uow, this.eventBus, this.request);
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

export interface UpdateBrandStatusByAdminCommand extends Command<Result<void>> {
  readonly brandId: string;
  readonly isActive: boolean;
}

/**
 * Platform Administrator command to suspend or reactivate an existing brand.
 */
export class UpdateBrandStatusByAdminHandler
  implements CommandHandler<UpdateBrandStatusByAdminCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, authz: AuthorizationPolicy, request: RequestContext) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateBrandStatusByAdminCommand): Promise<Result<void>> {
    const permCheck = this.authz.assertPermission('platform:brands:manage');
    if (!permCheck.ok) return permCheck;

    // Single-statement UoW write; PostgreSQL statement atomicity guarantees consistency.
    const rCols = BrandTable.cols;
    const updateCmd = sqlUpdate(BrandTable)
      .set({
        isActiveOverride: cmd.isActive,
      })
      .withAuditBump(this.request.actorId)
      .whereEq(rCols.id, cmd.brandId)
      .whereNull(rCols.deletedAt)
      .compile();

    const rowCount = await this.uow.execute(updateCmd);
    if (rowCount === 0) {
      return err(new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404));
    }

    return ok(undefined);
  }
}
