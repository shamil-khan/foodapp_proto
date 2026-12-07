import * as crypto from 'node:crypto';
import {
  BrandBranchTable,
  BrandLayoutTable,
  BrandTable,
  type DbExecutor,
  type HomePickupPrivacyMode,
  type KitchenType,
  type MenuSelectionMode,
  type OperationalStatus,
  PaymentConfigTable,
  sqlInsert,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type {
  BranchCreatedPayload,
  BranchSettingsUpdatedPayload,
  BrandRegisteredPayload,
} from '@/brand/domain/brand-events';
import type { DropPointConfig, TakeawayWhitelistEntry } from '@/brand/domain/location-privacy';
import { resolveTenantBootstrapPlan } from '@/brand/domain/tenant-bootstrap-strategy';
import type { BranchStatusCache } from '@/brand/infrastructure/branch-status-cache';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { EventBus } from '@/core/application/event-bus';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export function hashStaffPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function slugifyKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const RESERVED_BRAND_HANDLES = new Set([
  'register',
  'admin',
  'auth',
  'me',
]);

export interface RegisterBrandCommand
  extends Command<
    Result<{
      brandId: string;
      brandHandle: string;
      countryCode: string;
      currencyCode: string;
      branchId: string;
      branchKey: string;
      cityKey: string;
      ownerStaffId: string;
    }>
  > {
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

export class RegisterBrandHandler
  implements
    CommandHandler<
      RegisterBrandCommand,
      Result<{
        brandId: string;
        brandHandle: string;
        countryCode: string;
        currencyCode: string;
        branchId: string;
        branchKey: string;
        cityKey: string;
        ownerStaffId: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly eventBus: EventBus;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, eventBus: EventBus, request: RequestContext) {
    this.uow = uow;
    this.eventBus = eventBus;
    this.request = request;
  }

  private async insertBrandAndBranch(
    tx: DbExecutor,
    cmd: RegisterBrandCommand,
    cleanHandle: string,
    countryCode: string,
    currencyCode: string,
    cityKey: string,
    branchKey: string,
    plan: ReturnType<typeof resolveTenantBootstrapPlan>,
  ): Promise<{
    brandId: string;
    branchId: string;
  }> {
    const rCols = BrandTable.cols;
    const brandIns = sqlInsert(BrandTable)
      .values({
        name: cmd.brandName.trim(),
        handle: cleanHandle,
        countryCode,
        currencyCode,
        logoUrl: cmd.logoUrl ?? null,
        description: cmd.description ?? null,
        isActiveOverride: true,
        createdBy: this.request.actorId,
        updatedBy: this.request.actorId,
      })
      .returning([
        rCols.id,
      ])
      .compile();
    const brandRow = await tx.queryOne(brandIns);
    const brandId = brandRow?.id;
    if (!brandId) throw new Error('Failed to insert Brand');

    const supportsTakeaway = cmd.supportsTakeaway ?? plan.fulfillmentDefaults.supportsTakeaway;
    const supportsPlatformDelivery =
      cmd.supportsPlatformDelivery ?? plan.fulfillmentDefaults.supportsPlatformDelivery;

    const bCols = BrandBranchTable.cols;
    const branchIns = sqlInsert(BrandBranchTable)
      .values({
        brandId,
        name: cmd.branchName.trim(),
        branchKey,
        city: cmd.city.trim(),
        cityKey,
        county: cmd.county?.trim() || null,
        servesOnline: cmd.servesOnline ?? (supportsTakeaway || supportsPlatformDelivery),
        kitchenType: cmd.kitchenType,
        postcodeSector: cmd.postcodeSector.trim().toUpperCase(),
        streetAddress: cmd.streetAddress.trim(),
        areaLocality: cmd.areaLocality?.trim() ?? null,
        latitude: cmd.latitude?.toFixed(6) ?? null,
        longitude: cmd.longitude?.toFixed(6) ?? null,
        contactPersonName: cmd.contactPersonName.trim(),
        contactPersonPhone: cmd.contactPersonPhone.trim(),
        contactPersonEmail: cmd.contactPersonEmail?.trim() ?? null,
        supportsDineIn: cmd.supportsDineIn ?? plan.fulfillmentDefaults.supportsDineIn,
        supportsTakeaway,
        supportsPlatformDelivery,
        dropPointConfig: (cmd.dropPointConfig ?? null) as unknown as Record<string, unknown>,
        createdBy: this.request.actorId,
        updatedBy: this.request.actorId,
      })
      .returning([
        bCols.id,
      ])
      .compile();
    const branchRow = await tx.queryOne(branchIns);
    const branchId = branchRow?.id;
    if (!branchId) throw new Error('Failed to insert BrandBranch');
    return {
      brandId,
      branchId,
    };
  }

  async execute(cmd: RegisterBrandCommand): Promise<
    Result<{
      brandId: string;
      brandHandle: string;
      countryCode: string;
      currencyCode: string;
      branchId: string;
      branchKey: string;
      cityKey: string;
      ownerStaffId: string;
    }>
  > {
    const cleanHandle = slugifyKey(cmd.handle);
    const countryCode = cmd.countryCode.trim().toUpperCase();
    const currencyCode = cmd.currencyCode.trim().toUpperCase();
    if (RESERVED_BRAND_HANDLES.has(cleanHandle)) {
      return err(
        new DomainError(
          'RESERVED_HANDLE',
          `Brand handle "${cleanHandle}" is reserved by the platform.`,
          400,
        ),
      );
    }
    const cityKey = slugifyKey(cmd.city);
    const branchKey = slugifyKey(cmd.branchKey ?? cmd.branchName);

    const rCols = BrandTable.cols;
    const dupQ = sqlSelect(BrandTable)
      .select([
        rCols.id,
      ])
      .whereEq(rCols.handle, cleanHandle)
      .compile();
    if (await this.uow.exists(dupQ)) {
      return err(
        new DomainError(
          'HANDLE_TAKEN',
          `Brand handle "${cleanHandle}" is already registered.`,
          409,
        ),
      );
    }

    const plan = resolveTenantBootstrapPlan({
      kitchenType: cmd.kitchenType,
      isMultiBranchEnterprise: cmd.isMultiBranchEnterprise,
    });

    // Atomic UoW transaction: Brand, initial BrandBranch, BrandLayout, and PaymentConfig
    // commit together before BrandRegistered is published to downstream bounded contexts.
    const { brandId, branchId } = await this.uow.transaction(async (tx) => {
      const created = await this.insertBrandAndBranch(
        tx,
        cmd,
        cleanHandle,
        countryCode,
        currencyCode,
        cityKey,
        branchKey,
        plan,
      );
      const layoutQ = sqlInsert(BrandLayoutTable)
        .values({
          brandId: created.brandId,
          templateId: cmd.kitchenType === 'HOME_KITCHEN' ? 'home_creator_warm_v1' : 'pos_modern_v1',
          primaryColor: '#1E293B',
          createdBy: this.request.actorId,
          updatedBy: this.request.actorId,
        })
        .compile();
      await tx.execute(layoutQ);

      const payQ = sqlInsert(PaymentConfigTable)
        .values({
          brandId: created.brandId,
          routingPolicy: 'CENTRAL_ESCROW',
          createdBy: this.request.actorId,
          updatedBy: this.request.actorId,
        })
        .compile();
      await tx.execute(payQ);

      return created;
    });

    const ownerStaffId = crypto.randomUUID();

    await this.eventBus.publish([
      {
        eventId: crypto.randomUUID(),
        aggregateId: brandId,
        aggregateType: 'BrandAggregate',
        eventType: 'BrandRegistered',
        version: 1,
        occurredAt: new Date(),
        payload: {
          brandId,
          brandName: cmd.brandName.trim(),
          brandHandle: cleanHandle,
          countryCode,
          currencyCode,
          branchId,
          branchName: cmd.branchName.trim(),
          postcodeSector: cmd.postcodeSector.trim().toUpperCase(),
          kitchenType: cmd.kitchenType,
          isMultiBranchEnterprise: Boolean(cmd.isMultiBranchEnterprise),
          ownerStaffId,
          ownerName: cmd.ownerName.trim(),
          ownerEmail: cmd.ownerEmail.trim().toLowerCase(),
          ownerPhone: cmd.ownerPhone?.trim() || undefined,
          ownerPasswordHash: hashStaffPassword(cmd.ownerPassword),
        } satisfies BrandRegisteredPayload,
        metadata: {
          requestId: this.request.requestId,
          actorId: this.request.actorId,
          brandId,
        },
      },
    ]);

    return ok({
      brandId,
      brandHandle: cleanHandle,
      countryCode,
      currencyCode,
      branchId,
      branchKey,
      cityKey,
      ownerStaffId,
    });
  }
}

export interface CreateBrandBranchCommand
  extends Command<
    Result<{
      branchId: string;
      cityKey: string;
      branchKey: string;
    }>
  > {
  readonly brandId: string;
  readonly name: string;
  readonly branchKey?: string;
  readonly city: string;
  readonly county?: string;
  readonly servesOnline?: boolean;
  readonly kitchenType: KitchenType;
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
  readonly menuSelectionMode?: MenuSelectionMode;
}

export class CreateBrandBranchHandler
  implements
    CommandHandler<
      CreateBrandBranchCommand,
      Result<{
        branchId: string;
        cityKey: string;
        branchKey: string;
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

  private async insertBranchRow(
    cmd: CreateBrandBranchCommand,
    cityKey: string,
    branchKey: string,
    postcodeSector: string,
    menuSelectionMode: MenuSelectionMode,
  ): Promise<string> {
    const plan = resolveTenantBootstrapPlan({
      kitchenType: cmd.kitchenType,
    });
    const bCols = BrandBranchTable.cols;
    const supportsTakeaway = cmd.supportsTakeaway ?? plan.fulfillmentDefaults.supportsTakeaway;
    const supportsPlatformDelivery =
      cmd.supportsPlatformDelivery ?? plan.fulfillmentDefaults.supportsPlatformDelivery;

    const ins = sqlInsert(BrandBranchTable)
      .values({
        brandId: cmd.brandId,
        name: cmd.name.trim(),
        branchKey,
        city: cmd.city.trim(),
        cityKey,
        county: cmd.county?.trim() || null,
        servesOnline: cmd.servesOnline ?? (supportsTakeaway || supportsPlatformDelivery),
        kitchenType: cmd.kitchenType,
        postcodeSector,
        streetAddress: cmd.streetAddress.trim(),
        areaLocality: cmd.areaLocality?.trim() ?? null,
        latitude: cmd.latitude !== undefined ? cmd.latitude.toFixed(6) : null,
        longitude: cmd.longitude !== undefined ? cmd.longitude.toFixed(6) : null,
        contactPersonName: cmd.contactPersonName.trim(),
        contactPersonPhone: cmd.contactPersonPhone.trim(),
        contactPersonEmail: cmd.contactPersonEmail?.trim() ?? null,
        supportsDineIn: cmd.supportsDineIn ?? plan.fulfillmentDefaults.supportsDineIn,
        supportsTakeaway,
        supportsPlatformDelivery,
        menuSelectionMode,
        createdBy: this.request.actorId,
        updatedBy: this.request.actorId,
      })
      .returning([
        bCols.id,
      ])
      .compile();
    const inserted = await this.uow.queryOne(ins);
    if (!inserted?.id) throw new Error('Failed to create branch');
    return inserted.id;
  }

  async execute(cmd: CreateBrandBranchCommand): Promise<
    Result<{
      branchId: string;
      cityKey: string;
      branchKey: string;
    }>
  > {
    const access = this.authz.assertBrandAccess(cmd.brandId, 'brand:branches:create');
    if (!access.ok) return access;

    const rCols = BrandTable.cols;
    const brandRow = await this.uow.queryOne(
      sqlSelect(BrandTable)
        .select([
          rCols.name,
          rCols.countryCode,
          rCols.currencyCode,
        ])
        .whereEq(rCols.id, cmd.brandId)
        .activeOnly()
        .compile(),
    );

    const cityKey = slugifyKey(cmd.city);
    const branchKey = slugifyKey(cmd.branchKey ?? cmd.name);
    const bCols = BrandBranchTable.cols;
    const dup = sqlSelect(BrandBranchTable)
      .select([
        bCols.id,
      ])
      .whereEq(bCols.brandId, cmd.brandId)
      .whereEq(bCols.cityKey, cityKey)
      .whereEq(bCols.branchKey, branchKey)
      .activeOnly()
      .compile();
    if (await this.uow.exists(dup)) {
      return err(
        new DomainError(
          'BRANCH_EXISTS',
          `Branch "${branchKey}" already exists in city "${cityKey}".`,
          409,
        ),
      );
    }

    const menuSelectionMode = cmd.menuSelectionMode ?? 'ALL_BRAND_ITEMS';
    const postcodeSector = cmd.postcodeSector.trim().toUpperCase();
    const branchId = await this.insertBranchRow(
      cmd,
      cityKey,
      branchKey,
      postcodeSector,
      menuSelectionMode,
    );

    await this.eventBus.publish([
      {
        eventId: crypto.randomUUID(),
        aggregateId: branchId,
        aggregateType: 'BranchAggregate',
        eventType: 'BranchCreated',
        version: 1,
        occurredAt: new Date(),
        payload: {
          brandId: cmd.brandId,
          brandName: brandRow?.name ?? cmd.name.trim(),
          countryCode: brandRow?.countryCode ?? 'GB',
          currencyCode: brandRow?.currencyCode ?? 'GBP',
          branchId,
          branchName: cmd.name.trim(),
          postcodeSector,
          menuSelectionMode,
        } satisfies BranchCreatedPayload,
        metadata: {
          requestId: this.request.requestId,
          actorId: this.request.actorId,
          brandId: cmd.brandId,
        },
      },
    ]);

    return ok({
      branchId,
      cityKey,
      branchKey,
    });
  }
}

export interface UpdateBranchOperationalStatusCommand
  extends Command<
    Result<{
      operationalStatus: OperationalStatus;
      statusLockedUntil: string | null;
    }>
  > {
  readonly branchId: string;
  readonly operationalStatus: OperationalStatus;
  readonly reason?: string;
}

export class UpdateBranchOperationalStatusHandler
  implements
    CommandHandler<
      UpdateBranchOperationalStatusCommand,
      Result<{
        operationalStatus: OperationalStatus;
        statusLockedUntil: string | null;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly statusCache: BranchStatusCache;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    uow: UnitOfWork,
    statusCache: BranchStatusCache,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.uow = uow;
    this.statusCache = statusCache;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdateBranchOperationalStatusCommand): Promise<
    Result<{
      operationalStatus: OperationalStatus;
      statusLockedUntil: string | null;
    }>
  > {
    const access = this.authz.assertBranchAccess(
      cmd.branchId,
      'branch:status:manage',
      'platform:support:branch-override',
    );
    if (!access.ok) return access;

    const bCols = BrandBranchTable.cols;
    const lookup = sqlSelect(BrandBranchTable)
      .select([
        bCols.id,
        bCols.operationalStatus,
        bCols.statusLockedUntil,
      ])
      .whereEq(bCols.id, cmd.branchId)
      .activeOnly()
      .compile();
    const branch = await this.uow.queryOne(lookup);
    if (!branch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const now = new Date();

    // Enforce 60-minute BUSY_PAUSED cooldown lock unless overridden by a PLATFORM_STAFF admin.
    if (
      !this.authz.isPlatformAdmin() &&
      branch.operationalStatus === 'BUSY_PAUSED' &&
      branch.statusLockedUntil &&
      new Date(branch.statusLockedUntil) > now
    ) {
      return err(
        new DomainError(
          'STATUS_COOLDOWN_ACTIVE',
          `Branch status is locked in BUSY_PAUSED until ${new Date(branch.statusLockedUntil).toISOString()}.`,
          409,
        ),
      );
    }

    const lockedUntil =
      cmd.operationalStatus === 'BUSY_PAUSED' ? new Date(now.getTime() + 60 * 60 * 1000) : null;
    const upd = sqlUpdate(BrandBranchTable)
      .set({
        operationalStatus: cmd.operationalStatus,
        statusLockedUntil: lockedUntil,
        statusReason: cmd.reason?.trim() ?? null,
      })
      .withAuditBump(this.request.actorId)
      .whereEq(bCols.id, cmd.branchId)
      .whereNull(bCols.deletedAt)
      .compile();
    await this.uow.execute(upd);

    const lockedUntilIso = lockedUntil ? lockedUntil.toISOString() : null;
    await this.statusCache.setStatus({
      branchId: cmd.branchId,
      operationalStatus: cmd.operationalStatus,
      statusLockedUntil: lockedUntilIso,
      statusReason: cmd.reason?.trim() ?? null,
    });

    return ok({
      operationalStatus: cmd.operationalStatus,
      statusLockedUntil: lockedUntilIso,
    });
  }
}

export interface UpdateBranchSettingsCommand extends Command<Result<void>> {
  readonly branchId: string;
  readonly county?: string | null;
  readonly servesOnline?: boolean;
  readonly supportsDineIn?: boolean;
  readonly supportsTakeaway?: boolean;
  readonly supportsPlatformDelivery?: boolean;
  readonly homePickupPrivacyMode?: HomePickupPrivacyMode;
  readonly dropPointConfig?: DropPointConfig | null;
  readonly menuSelectionMode?: MenuSelectionMode;
  readonly scheduleConfig?: Record<string, unknown>;
  readonly contactPersonName?: string;
  readonly contactPersonPhone?: string;
  readonly contactPersonEmail?: string | null;
}

export class UpdateBranchSettingsHandler
  implements CommandHandler<UpdateBranchSettingsCommand, Result<void>>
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

  async execute(cmd: UpdateBranchSettingsCommand): Promise<Result<void>> {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'branch:settings:manage');
    if (!access.ok) return access;
    const bCols = BrandBranchTable.cols;
    const sel = sqlSelect(BrandBranchTable)
      .select([
        bCols.brandId,
      ])
      .whereEq(bCols.id, cmd.branchId)
      .activeOnly()
      .compile();
    const branch = await this.uow.queryOne(sel);
    if (!branch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const upd = sqlUpdate(BrandBranchTable)
      .set({
        county: cmd.county !== undefined ? (cmd.county?.trim() ?? null) : undefined,
        servesOnline: cmd.servesOnline,
        supportsDineIn: cmd.supportsDineIn,
        supportsTakeaway: cmd.supportsTakeaway,
        supportsPlatformDelivery: cmd.supportsPlatformDelivery,
        homePickupPrivacyMode: cmd.homePickupPrivacyMode,
        dropPointConfig:
          cmd.dropPointConfig !== undefined
            ? (cmd.dropPointConfig as unknown as Record<string, unknown>)
            : undefined,
        menuSelectionMode: cmd.menuSelectionMode,
        scheduleConfig: cmd.scheduleConfig,
        contactPersonName: cmd.contactPersonName,
        contactPersonPhone: cmd.contactPersonPhone,
        contactPersonEmail: cmd.contactPersonEmail,
      })
      .withAuditBump(this.request.actorId)
      .whereEq(bCols.id, cmd.branchId)
      .whereNull(bCols.deletedAt)
      .compile();

    await this.uow.execute(upd);

    if (cmd.menuSelectionMode !== undefined) {
      await this.eventBus.publish([
        {
          eventId: crypto.randomUUID(),
          aggregateId: cmd.branchId,
          aggregateType: 'BranchAggregate',
          eventType: 'BranchSettingsUpdated',
          version: 1,
          occurredAt: new Date(),
          payload: {
            brandId: branch.brandId,
            branchId: cmd.branchId,
            menuSelectionMode: cmd.menuSelectionMode,
          } satisfies BranchSettingsUpdatedPayload,
          metadata: {
            requestId: this.request.requestId,
            actorId: this.request.actorId,
            brandId: branch.brandId,
          },
        },
      ]);
    }
    return ok(undefined);
  }
}

export interface ReviewTakeawayWhitelistCommand extends Command<Result<void>> {
  readonly branchId: string;
  readonly customerUserId: string;
  readonly decision: 'APPROVED' | 'REJECTED';
}

export class ReviewTakeawayWhitelistHandler
  implements CommandHandler<ReviewTakeawayWhitelistCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, authz: AuthorizationPolicy, request: RequestContext) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: ReviewTakeawayWhitelistCommand): Promise<Result<void>> {
    const access = this.authz.assertBranchAccess(cmd.branchId, 'branch:whitelist:manage');
    if (!access.ok) return access;
    const bCols = BrandBranchTable.cols;
    const sel = sqlSelect(BrandBranchTable)
      .select([
        bCols.id,
        bCols.approvedTakeawayUserIds,
      ])
      .whereEq(bCols.id, cmd.branchId)
      .activeOnly()
      .compile();
    const branch = await this.uow.queryOne(sel);
    if (!branch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Branch not found.', 404));
    }

    const current = Array.isArray(branch.approvedTakeawayUserIds)
      ? (branch.approvedTakeawayUserIds as unknown as TakeawayWhitelistEntry[])
      : [];
    const filtered = current.filter((e) => e.userId !== cmd.customerUserId);
    filtered.push({
      userId: cmd.customerUserId,
      status: cmd.decision,
    });
    const upd = sqlUpdate(BrandBranchTable)
      .set({
        approvedTakeawayUserIds: JSON.stringify(filtered) as unknown as Record<string, unknown>,
      })
      .withAuditBump(this.request.actorId)
      .whereEq(bCols.id, cmd.branchId)
      .whereNull(bCols.deletedAt)
      .compile();
    await this.uow.execute(upd);
    return ok(undefined);
  }
}
