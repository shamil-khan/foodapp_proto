import {
  CustomerAddressTable,
  CustomerFavoriteTable,
  CustomerSavedSearchTable,
  sqlSelect,
} from '@foodapp/db';
import type { RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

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

// Loads saved delivery addresses, recent searches (max 25), and favorites for a customer
export class GetCustomerPreferencesQueryHandler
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

    // Query addresses, recent searches, and favorites in parallel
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
