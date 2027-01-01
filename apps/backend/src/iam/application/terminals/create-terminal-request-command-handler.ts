import * as crypto from 'node:crypto';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import type { DeviceProvisioningStatus, TerminalMode } from '@/core/domain/shared-types';
import type { BrandDirectory } from '@/iam/application/contracts/brand-directory';
import { TerminalRequestAggregate } from '@/iam/domain/pos-terminal-aggregate';

export interface CreateTerminalRequestResult {
  readonly requestId: string;
  readonly status: DeviceProvisioningStatus;
}

export interface CreateTerminalRequestCommand extends Command<CreateTerminalRequestResult> {
  readonly brandId?: string;
  readonly branchId: string;
  readonly quantity?: number;
  readonly terminalMode?: TerminalMode;
  readonly hardwareNotes?: string | null;
  readonly shippingAddress: string;
}

// CommandHandler -> TerminalRequestAggregate -> TerminalRequestSubmitted -> DomainEventCommitter
export class CreateTerminalRequestCommandHandler
  implements CommandHandler<CreateTerminalRequestCommand, CreateTerminalRequestResult>
{
  private readonly committer: DomainEventCommitter;
  private readonly directory: BrandDirectory;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(
    committer: DomainEventCommitter,
    directory: BrandDirectory,
    authz: AuthorizationPolicy,
    request: RequestContext,
  ) {
    this.committer = committer;
    this.directory = directory;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: CreateTerminalRequestCommand): Promise<Result<CreateTerminalRequestResult>> {
    const branch = await this.directory.findBranchWithBrand(cmd.branchId);
    if (!branch) {
      return err(new DomainError('BRANCH_NOT_FOUND', 'Target branch not found.', 404));
    }

    const brandId = cmd.brandId ?? branch.brandId;
    if (branch.brandId !== brandId) {
      return err(
        new DomainError('BRANCH_FORBIDDEN', 'Branch does not belong to target brand.', 403),
      );
    }

    const access = this.authz.assertBranchAccess(branch.branchId, 'pos:terminal:pair');
    if (!access.ok) return access;

    const requestId = crypto.randomUUID();
    const reqRes = TerminalRequestAggregate.submitRequest(
      requestId,
      {
        brandId,
        branchId: branch.branchId,
        requestedByStaffId: this.request.actorId,
        quantity: cmd.quantity,
        terminalMode: cmd.terminalMode,
        hardwareNotes: cmd.hardwareNotes,
        shippingAddress: cmd.shippingAddress,
      },
      {
        requestId: this.request.requestId,
        actorId: this.request.actorId,
        brandId,
      },
    );
    if (!reqRes.ok) return reqRes;

    // Commit TerminalRequestSubmitted event & notify TerminalRequestSubmittedEventHandler
    await this.committer.commit(reqRes.value);
    return ok({
      requestId: reqRes.value.id,
      status: reqRes.value.snapshot.status,
    });
  }
}
