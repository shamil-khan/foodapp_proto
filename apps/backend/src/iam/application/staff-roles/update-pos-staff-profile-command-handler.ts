import type { FileStoragePort } from '@/config/storage';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { StaffIdProofInput } from '@/iam/domain/iam-events';
import {
  StaffMemberAggregate,
  type StaffMemberAggregateState,
} from '@/iam/domain/staff-member-aggregate';

export interface UpdatePosStaffProfileCommand extends Command {
  readonly staffId: string;
  readonly fullName?: string;
  readonly preferredName?: string | null;
  readonly email?: string | null;
  readonly primaryPhone?: string | null;
  readonly secondaryPhone?: string | null;
  readonly whatsappNumber?: string | null;
  readonly primaryAddress?: string | null;
  readonly secondaryAddress?: string | null;
  readonly avatarUrl?: string | null;
  readonly idProofs?: readonly (StaffIdProofInput | undefined)[];
  readonly designation?: string | null;
}

function collectReplacedAssetUrls(
  before: StaffMemberAggregateState,
  after: StaffMemberAggregateState,
): readonly string[] {
  const replaced: string[] = [];
  if (before.avatarUrl && before.avatarUrl !== after.avatarUrl) {
    replaced.push(before.avatarUrl);
  }

  const nextValues = new Set(
    after.idProofs.map((p) => p.value).filter((v): v is string => Boolean(v)),
  );
  for (const prev of before.idProofs) {
    if (prev.value && !nextValues.has(prev.value)) {
      replaced.push(prev.value);
    }
  }

  return replaced;
}

// Rehydrate -> StaffMemberAggregate.updateProfile -> PosStaffProfileUpdated -> cleanup replaced files
export class UpdatePosStaffProfileCommandHandler
  implements CommandHandler<UpdatePosStaffProfileCommand>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly fileStorage: FileStoragePort;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    fileStorage: FileStoragePort,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.fileStorage = fileStorage;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: UpdatePosStaffProfileCommand): Promise<Result<void>> {
    const baseline = await this.directory.loadStaffMemberBaseline(cmd.staffId);
    const staff = await this.rehydrator.rehydrate(
      cmd.staffId,
      StaffMemberAggregate.empty,
      baseline,
    );

    if (!staff) {
      return err(new DomainError('STAFF_NOT_FOUND', `Staff member ${cmd.staffId} not found.`, 404));
    }

    const brandId = staff.snapshot.brandId;
    const previousSnapshot: StaffMemberAggregateState = Object.assign({}, staff.snapshot);
    const isSelf = this.request.actorSource === 'POS_STAFF' && this.request.actorId === staff.id;

    if (!isSelf) {
      const access = this.authz.assertBrandAccess(brandId, 'staff:member:update');
      if (!access.ok) return access;
    } else if (this.request.brandId !== brandId) {
      return err(
        new DomainError(
          'BRAND_SCOPE_DENIED',
          'Cannot update a staff profile outside your active brand.',
          403,
        ),
      );
    }

    const updateRes = staff.updateProfile(
      {
        fullName: cmd.fullName,
        preferredName: cmd.preferredName,
        email: cmd.email,
        primaryPhone: cmd.primaryPhone,
        secondaryPhone: cmd.secondaryPhone,
        whatsappNumber: cmd.whatsappNumber,
        primaryAddress: cmd.primaryAddress,
        secondaryAddress: cmd.secondaryAddress,
        avatarUrl: cmd.avatarUrl,
        idProofs: cmd.idProofs,
        designation: cmd.designation,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );

    if (!updateRes.ok) return updateRes;
    await this.committer.commit(staff);

    const replacedUrls = collectReplacedAssetUrls(previousSnapshot, staff.snapshot);
    for (const staleUrl of replacedUrls) {
      await this.fileStorage.deleteStaffFile(staleUrl);
    }

    return ok(undefined);
  }
}
