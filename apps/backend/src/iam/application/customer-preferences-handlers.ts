import {
  CustomerAddressTable,
  CustomerFavoriteTable,
  CustomerSavedSearchTable,
  type DbExecutor,
  sqlInsert,
  sqlSelect,
  sqlSoftDelete,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler, Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface IpGeoLocationDto {
  readonly city: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly countryCode: string;
  readonly country: string;
  readonly source: 'IP_HEADER' | 'DEFAULT_FALLBACK';
}

export interface ResolveIpGeoLocationQuery extends Query<IpGeoLocationDto> {
  readonly forwardedCity?: string;
  readonly forwardedCountry?: string;
}

export class ResolveIpGeoLocationHandler
  implements QueryHandler<ResolveIpGeoLocationQuery, IpGeoLocationDto>
{
  private static readonly DEFAULT_CITY_PRESETS: Record<
    string,
    {
      city: string;
      county: string;
      postcodeSector: string;
      countryCode: string;
      country: string;
    }
  > = {
    london: {
      city: 'London',
      county: 'Greater London',
      postcodeSector: 'E1',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    manchester: {
      city: 'Manchester',
      county: 'Greater Manchester',
      postcodeSector: 'M1',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    bristol: {
      city: 'Bristol',
      county: 'Bristol',
      postcodeSector: 'BS8',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    birmingham: {
      city: 'Birmingham',
      county: 'West Midlands',
      postcodeSector: 'B15',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
    leeds: {
      city: 'Leeds',
      county: 'West Yorkshire',
      postcodeSector: 'LS1',
      countryCode: 'GB',
      country: 'United Kingdom',
    },
  };

  async execute(query: ResolveIpGeoLocationQuery): Promise<IpGeoLocationDto> {
    const rawCity = query.forwardedCity?.trim().toLowerCase() ?? '';
    const rawCountry = query.forwardedCountry?.trim() ?? '';
    const resolvedCountryCode = /^[A-Za-z]{2}$/.test(rawCountry) ? rawCountry.toUpperCase() : 'GB';
    if (rawCity && ResolveIpGeoLocationHandler.DEFAULT_CITY_PRESETS[rawCity]) {
      const matched = ResolveIpGeoLocationHandler.DEFAULT_CITY_PRESETS[rawCity];
      return {
        city: matched.city,
        county: matched.county,
        postcodeSector: matched.postcodeSector,
        countryCode: resolvedCountryCode,
        country: rawCountry.length > 2 ? rawCountry : matched.country,
        source: 'IP_HEADER',
      };
    }

    return {
      city: 'London',
      county: 'Greater London',
      postcodeSector: 'SW1A',
      countryCode: resolvedCountryCode,
      country: rawCountry.length > 2 ? rawCountry : 'United Kingdom',
      source: 'DEFAULT_FALLBACK',
    };
  }
}

export interface CustomerAddressDto {
  readonly id: string;
  readonly label: string;
  readonly recipientName: string;
  readonly city: string;
  readonly county: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly isDefault: boolean;
}

export interface CustomerSavedSearchDto {
  readonly id: string;
  readonly searchType: string;
  readonly queryText: string;
  readonly city: string | null;
  readonly county: string | null;
  readonly postcodeSector: string | null;
  readonly tag: string | null;
  readonly lastUsedAt: string;
}

export interface CustomerFavoriteDto {
  readonly id: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly titleSnapshot: string;
  readonly subtitleSnapshot: string | null;
  readonly imageUrlSnapshot: string | null;
  readonly brandHandle: string | null;
  readonly branchId: string | null;
  readonly cityKey: string | null;
  readonly branchKey: string | null;
}

export interface CustomerPreferencesSnapshotDto {
  readonly addresses: readonly CustomerAddressDto[];
  readonly savedSearches: readonly CustomerSavedSearchDto[];
  readonly favorites: readonly CustomerFavoriteDto[];
}

export interface GetCustomerPreferencesQuery
  extends Query<Result<CustomerPreferencesSnapshotDto>> {}

export class GetCustomerPreferencesHandler
  implements QueryHandler<GetCustomerPreferencesQuery, Result<CustomerPreferencesSnapshotDto>>
{
  private readonly readRepo: ReadRepository;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, request: RequestContext) {
    this.readRepo = readRepo;
    this.request = request;
  }

  async execute(): Promise<Result<CustomerPreferencesSnapshotDto>> {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    const userId = this.request.actorId;
    const aCols = CustomerAddressTable.cols;
    const sCols = CustomerSavedSearchTable.cols;
    const fCols = CustomerFavoriteTable.cols;

    const [addrRows, searchRows, favRows] = await Promise.all([
      this.readRepo.findMany(
        sqlSelect(CustomerAddressTable)
          .whereEq(aCols.userId, userId)
          .activeOnly()
          .orderBy(aCols.isDefault, 'DESC')
          .orderBy(aCols.createdAt, 'DESC')
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(CustomerSavedSearchTable)
          .whereEq(sCols.userId, userId)
          .activeOnly()
          .orderBy(sCols.lastUsedAt, 'DESC')
          .take(25)
          .compile(),
      ),
      this.readRepo.findMany(
        sqlSelect(CustomerFavoriteTable)
          .whereEq(fCols.userId, userId)
          .activeOnly()
          .orderBy(fCols.createdAt, 'DESC')
          .compile(),
      ),
    ]);

    return ok({
      addresses: addrRows.map((a) => ({
        id: a.id,
        label: a.label,
        recipientName: a.recipientName,
        city: a.city,
        county: a.county,
        postcodeSector: a.postcodeSector,
        streetAddress: a.streetAddress,
        isDefault: a.isDefault,
      })),
      savedSearches: searchRows.map((s) => ({
        id: s.id,
        searchType: s.searchType,
        queryText: s.queryText,
        city: s.city,
        county: s.county,
        postcodeSector: s.postcodeSector,
        tag: s.tag,
        lastUsedAt: new Date(s.lastUsedAt).toISOString(),
      })),
      favorites: favRows.map((f) => ({
        id: f.id,
        targetType: f.targetType,
        targetId: f.targetId,
        titleSnapshot: f.titleSnapshot,
        subtitleSnapshot: f.subtitleSnapshot,
        imageUrlSnapshot: f.imageUrlSnapshot,
        brandHandle: f.brandHandle,
        branchId: f.branchId,
        cityKey: f.cityKey,
        branchKey: f.branchKey,
      })),
    });
  }
}

export interface CreateCustomerAddressCommand
  extends Command<
    Result<{
      readonly addressId: string;
    }>
  > {
  readonly label: string;
  readonly recipientName: string;
  readonly city: string;
  readonly county?: string | null;
  readonly postcodeSector: string;
  readonly streetAddress: string;
  readonly isDefault?: boolean;
}

export class CreateCustomerAddressHandler
  implements
    CommandHandler<
      CreateCustomerAddressCommand,
      Result<{
        readonly addressId: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, request: RequestContext) {
    this.uow = uow;
    this.request = request;
  }

  async execute(cmd: CreateCustomerAddressCommand): Promise<
    Result<{
      readonly addressId: string;
    }>
  > {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    const userId = this.request.actorId;
    const aCols = CustomerAddressTable.cols;

    const addressId = await this.uow.transaction(async (tx) => {
      const existing = await tx.queryMany(
        sqlSelect(CustomerAddressTable)
          .select([
            aCols.id,
          ])
          .whereEq(aCols.userId, userId)
          .activeOnly()
          .compile(),
      );
      const makeDefault = cmd.isDefault ?? existing.length === 0;
      if (makeDefault && existing.length > 0) {
        await tx.execute(
          sqlUpdate(CustomerAddressTable)
            .set({
              isDefault: false,
            })
            .withAuditBump(userId)
            .whereEq(aCols.userId, userId)
            .whereNull(aCols.deletedAt)
            .compile(),
        );
      }

      const row = await tx.queryOne(
        sqlInsert(CustomerAddressTable)
          .values({
            userId,
            label: cmd.label.trim(),
            recipientName: cmd.recipientName.trim(),
            city: cmd.city.trim(),
            county: cmd.county?.trim() || null,
            postcodeSector: cmd.postcodeSector.trim().toUpperCase(),
            streetAddress: cmd.streetAddress.trim(),
            isDefault: makeDefault,
            createdBy: userId,
            updatedBy: userId,
          })
          .returning([
            aCols.id,
          ])
          .compile(),
      );
      if (!row?.id) throw new Error('Failed to create CustomerAddress');
      return row.id;
    });

    return ok({
      addressId,
    });
  }
}

export interface DeleteCustomerAddressCommand extends Command<Result<void>> {
  readonly addressId: string;
}

export class DeleteCustomerAddressHandler
  implements CommandHandler<DeleteCustomerAddressCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, request: RequestContext) {
    this.uow = uow;
    this.request = request;
  }

  async execute(cmd: DeleteCustomerAddressCommand): Promise<Result<void>> {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    const aCols = CustomerAddressTable.cols;
    const found = await this.uow.queryOne(
      sqlSelect(CustomerAddressTable)
        .select([
          aCols.id,
        ])
        .whereEq(aCols.id, cmd.addressId)
        .whereEq(aCols.userId, this.request.actorId)
        .activeOnly()
        .compile(),
    );
    if (!found) {
      return err(new DomainError('NOT_FOUND', 'Saved address not found.', 404));
    }
    await this.uow.execute(sqlSoftDelete(CustomerAddressTable, found.id, this.request.actorId));
    return ok(undefined);
  }
}

export interface SaveCustomerSearchInput {
  readonly searchType: string;
  readonly queryText: string;
  readonly city?: string | null;
  readonly county?: string | null;
  readonly postcodeSector?: string | null;
  readonly tag?: string | null;
}

async function upsertSavedSearchRow(
  tx: DbExecutor,
  userId: string,
  input: SaveCustomerSearchInput,
): Promise<void> {
  const cleanQuery = input.queryText.trim();
  const cleanTag = input.tag?.trim() || null;
  const cleanCity = input.city?.trim() || null;
  const cleanCounty = input.county?.trim() || null;
  const cleanPostcode = input.postcodeSector?.trim().toUpperCase() || null;
  if (!cleanQuery && !cleanTag && !cleanCity && !cleanCounty && !cleanPostcode) {
    return;
  }

  const sCols = CustomerSavedSearchTable.cols;
  const existingRows = await tx.queryMany(
    sqlSelect(CustomerSavedSearchTable)
      .whereEq(sCols.userId, userId)
      .activeOnly()
      .orderBy(sCols.lastUsedAt, 'DESC')
      .compile(),
  );

  const dup = existingRows.find(
    (r) =>
      r.searchType === input.searchType &&
      r.queryText.toLowerCase() === cleanQuery.toLowerCase() &&
      (r.city ?? '') === (cleanCity ?? '') &&
      (r.county ?? '') === (cleanCounty ?? '') &&
      (r.postcodeSector ?? '') === (cleanPostcode ?? '') &&
      (r.tag ?? '') === (cleanTag ?? ''),
  );

  if (dup) {
    await tx.execute(
      sqlUpdate(CustomerSavedSearchTable)
        .set({
          lastUsedAt: new Date(),
        })
        .withAuditBump(userId)
        .whereEq(sCols.id, dup.id)
        .compile(),
    );
    return;
  }

  await tx.execute(
    sqlInsert(CustomerSavedSearchTable)
      .values({
        userId,
        searchType: input.searchType,
        queryText: cleanQuery || cleanTag || cleanCity || cleanPostcode || 'Search',
        city: cleanCity,
        county: cleanCounty,
        postcodeSector: cleanPostcode,
        tag: cleanTag,
        lastUsedAt: new Date(),
        createdBy: userId,
        updatedBy: userId,
      })
      .compile(),
  );

  if (existingRows.length >= 25) {
    for (const stale of existingRows.slice(24)) {
      await tx.execute(sqlSoftDelete(CustomerSavedSearchTable, stale.id, userId));
    }
  }
}

export interface SaveCustomerSearchCommand extends Command<Result<void>>, SaveCustomerSearchInput {}

export class SaveCustomerSearchHandler
  implements CommandHandler<SaveCustomerSearchCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, request: RequestContext) {
    this.uow = uow;
    this.request = request;
  }

  async execute(cmd: SaveCustomerSearchCommand): Promise<Result<void>> {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    await this.uow.transaction(async (tx) => {
      await upsertSavedSearchRow(tx, this.request.actorId, cmd);
    });
    return ok(undefined);
  }
}

export interface ToggleCustomerFavoriteInput {
  readonly targetType: 'BRAND' | 'BRANCH' | 'DISH';
  readonly targetId: string;
  readonly titleSnapshot: string;
  readonly subtitleSnapshot?: string | null;
  readonly imageUrlSnapshot?: string | null;
  readonly brandHandle?: string | null;
  readonly branchId?: string | null;
  readonly cityKey?: string | null;
  readonly branchKey?: string | null;
}

async function upsertFavoriteRow(
  tx: DbExecutor,
  userId: string,
  input: ToggleCustomerFavoriteInput,
  removeIfExists: boolean,
): Promise<boolean> {
  const fCols = CustomerFavoriteTable.cols;
  const existing = await tx.queryOne(
    sqlSelect(CustomerFavoriteTable)
      .select([
        fCols.id,
      ])
      .whereEq(fCols.userId, userId)
      .whereEq(fCols.targetType, input.targetType)
      .whereEq(fCols.targetId, input.targetId)
      .activeOnly()
      .compile(),
  );

  if (existing) {
    if (removeIfExists) {
      await tx.execute(sqlSoftDelete(CustomerFavoriteTable, existing.id, userId));
      return false;
    }
    return true;
  }

  await tx.execute(
    sqlInsert(CustomerFavoriteTable)
      .values({
        userId,
        targetType: input.targetType,
        targetId: input.targetId,
        titleSnapshot: input.titleSnapshot.trim(),
        subtitleSnapshot: input.subtitleSnapshot?.trim() || null,
        imageUrlSnapshot: input.imageUrlSnapshot?.trim() || null,
        brandHandle: input.brandHandle?.trim() || null,
        branchId: input.branchId ?? null,
        cityKey: input.cityKey?.trim() || null,
        branchKey: input.branchKey?.trim() || null,
        createdBy: userId,
        updatedBy: userId,
      })
      .compile(),
  );
  return true;
}

export interface ToggleCustomerFavoriteCommand
  extends Command<
      Result<{
        readonly favorited: boolean;
      }>
    >,
    ToggleCustomerFavoriteInput {}

export class ToggleCustomerFavoriteHandler
  implements
    CommandHandler<
      ToggleCustomerFavoriteCommand,
      Result<{
        readonly favorited: boolean;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, request: RequestContext) {
    this.uow = uow;
    this.request = request;
  }

  async execute(cmd: ToggleCustomerFavoriteCommand): Promise<
    Result<{
      readonly favorited: boolean;
    }>
  > {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    const favorited = await this.uow.transaction(async (tx) =>
      upsertFavoriteRow(tx, this.request.actorId, cmd, true),
    );
    return ok({
      favorited,
    });
  }
}

export interface SyncGuestCustomerDataCommand extends Command<Result<void>> {
  readonly addresses?: readonly CreateCustomerAddressCommand[];
  readonly savedSearches?: readonly SaveCustomerSearchInput[];
  readonly favorites?: readonly ToggleCustomerFavoriteInput[];
}

export class SyncGuestCustomerDataHandler
  implements CommandHandler<SyncGuestCustomerDataCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, request: RequestContext) {
    this.uow = uow;
    this.request = request;
  }

  async execute(cmd: SyncGuestCustomerDataCommand): Promise<Result<void>> {
    if (this.request.actorSource !== 'CUSTOMER') {
      return err(new DomainError('FORBIDDEN', 'Customer session required.', 403));
    }
    const userId = this.request.actorId;
    const aCols = CustomerAddressTable.cols;

    await this.uow.transaction(async (tx) => {
      for (const addr of cmd.addresses ?? []) {
        const dup = await tx.queryOne(
          sqlSelect(CustomerAddressTable)
            .select([
              aCols.id,
            ])
            .whereEq(aCols.userId, userId)
            .whereEq(aCols.postcodeSector, addr.postcodeSector.trim().toUpperCase())
            .whereEq(aCols.streetAddress, addr.streetAddress.trim())
            .activeOnly()
            .compile(),
        );
        if (!dup) {
          await tx.execute(
            sqlInsert(CustomerAddressTable)
              .values({
                userId,
                label: addr.label.trim(),
                recipientName: addr.recipientName.trim(),
                city: addr.city.trim(),
                county: addr.county?.trim() || null,
                postcodeSector: addr.postcodeSector.trim().toUpperCase(),
                streetAddress: addr.streetAddress.trim(),
                isDefault: Boolean(addr.isDefault),
                createdBy: userId,
                updatedBy: userId,
              })
              .compile(),
          );
        }
      }

      for (const search of cmd.savedSearches ?? []) {
        await upsertSavedSearchRow(tx, userId, search);
      }

      for (const fav of cmd.favorites ?? []) {
        await upsertFavoriteRow(tx, userId, fav, false);
      }
    });

    return ok(undefined);
  }
}
