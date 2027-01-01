import { BrandTable, sqlSelect } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Query, QueryHandler } from '@/core/application/cqrs';
import { DomainError } from '@/core/domain/result';
import type { ReadRepository } from '@/core/infrastructure/read-repository';

export interface BrandRecoveryKeyDto {
  readonly brandId: string;
  readonly recoveryPublicKey: string;
  readonly recoveryKeyVersion: number;
}

export interface GetBrandRecoveryKeyQuery extends Query<BrandRecoveryKeyDto> {
  readonly brandId?: string;
}

// Returns active brand public key used by paired POS terminals to encrypt offline recovery bundles
export class GetBrandRecoveryKeyQueryHandler
  implements QueryHandler<GetBrandRecoveryKeyQuery, BrandRecoveryKeyDto>
{
  private readonly readRepo: ReadRepository;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(readRepo: ReadRepository, authz: AuthorizationPolicy, request: RequestContext) {
    this.readRepo = readRepo;
    this.authz = authz;
    this.request = request;
  }

  async execute(query: GetBrandRecoveryKeyQuery): Promise<BrandRecoveryKeyDto> {
    const brandId = query.brandId ?? this.request.brandId ?? '';
    const access = this.authz.assertBrandAccess(brandId);
    if (!access.ok) {
      throw new DomainError(access.error.code, access.error.message, 403);
    }

    const rCols = BrandTable.cols;
    const row = await this.readRepo.findOne(
      sqlSelect(BrandTable)
        .select([
          rCols.id,
          rCols.recoveryPublicKey,
          rCols.recoveryKeyVersion,
        ])
        .whereEq(rCols.id, brandId)
        .activeOnly()
        .compile(),
    );
    if (!row) {
      throw new DomainError('BRAND_NOT_FOUND', 'Brand not found.', 404);
    }

    return {
      brandId: row.id,
      recoveryPublicKey: row.recoveryPublicKey,
      recoveryKeyVersion: row.recoveryKeyVersion,
    };
  }
}
