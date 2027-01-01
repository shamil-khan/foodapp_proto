import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import { validateNumericPin, validateStaffCode } from '@/iam/domain/terminal-pairing';

export interface SetStaffPinResult {
  readonly staffId: string;
  readonly staffCode: string;
}

export interface SetStaffPinCommand extends Command<SetStaffPinResult> {
  readonly staffId: string;
  readonly staffCode?: string;
  readonly pin: string;
}

// Rehydrate -> StaffMemberAggregate.configurePin -> StaffPinConfigured -> DomainEventCommitter
export class SetStaffPinCommandHandler
  implements CommandHandler<SetStaffPinCommand, SetStaffPinResult>
{
  private readonly rehydrator: AggregateRehydrator;
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly crypto: CredentialCrypto;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    rehydrator: AggregateRehydrator,
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    cryptoService: CredentialCrypto,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.rehydrator = rehydrator;
    this.committer = committer;
    this.directory = directory;
    this.crypto = cryptoService;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: SetStaffPinCommand): Promise<Result<SetStaffPinResult>> {
    // Load v0 baseline for seeded/projected staff rows and replay PgEventStore events
    const baseline = await this.directory.loadStaffMemberBaseline(cmd.staffId);
    const staff = await this.rehydrator.rehydrate(
      cmd.staffId,
      StaffMemberAggregate.empty,
      baseline,
    );
    if (!staff) {
      return err(new DomainError('STAFF_NOT_FOUND', 'Staff member not found.', 404));
    }

    const brandId = staff.snapshot.brandId;
    const isSelf = this.request.actorSource === 'POS_STAFF' && this.request.actorId === staff.id;
    if (!isSelf) {
      const access = this.authz.assertBrandAccess(brandId, 'staff:pin:update');
      if (!access.ok) return access;
    }

    const codeCheck = await this.validateRequestedCode(brandId, staff.id, isSelf, cmd.staffCode);
    if (!codeCheck.ok) return codeCheck;

    const validPin = validateNumericPin(cmd.pin);
    if (!validPin.ok) return validPin;

    const pinRes = staff.configurePin(
      {
        requestedCode: cmd.staffCode,
        pinHash: this.crypto.hashNumericPin(validPin.value),
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!pinRes.ok) return pinRes;

    // Commit StaffPinConfigured event & notify StaffPinConfiguredEventHandler
    await this.committer.commit(staff);
    return ok({
      staffId: staff.id,
      staffCode: staff.snapshot.staffCode ?? '',
    });
  }

  private async validateRequestedCode(
    brandId: string,
    staffId: string,
    isSelf: boolean,
    requestedCode?: string,
  ): Promise<Result<void>> {
    if (requestedCode === undefined) return ok(undefined);
    if (isSelf && !this.authz.hasPermission('staff:pin:update')) {
      return err(
        new DomainError(
          'FORBIDDEN',
          'Only staff managers can assign or change numeric staff codes.',
          403,
        ),
      );
    }
    const codeRes = validateStaffCode(requestedCode);
    if (!codeRes.ok) return codeRes;
    if (await this.directory.isStaffCodeTaken(brandId, codeRes.value, staffId)) {
      return err(
        new DomainError(
          'STAFF_CODE_TAKEN',
          `Staff code "${codeRes.value}" is already assigned to another staff member.`,
          409,
        ),
      );
    }
    return ok(undefined);
  }
}
