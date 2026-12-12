import { PosTerminalDeviceTable, sqlSelect, sqlUpdate, type UnitOfWork } from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

export interface RevokePosDeviceCommand extends Command<Result<void>> {
  readonly deviceId: string;
}

export class RevokePosDeviceHandler
  implements CommandHandler<RevokePosDeviceCommand, Result<void>>
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;

  constructor(uow: UnitOfWork, authz: AuthorizationPolicy, request: RequestContext) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
  }

  async execute(cmd: RevokePosDeviceCommand): Promise<Result<void>> {
    const dCols = PosTerminalDeviceTable.cols;
    const device = await this.uow.queryOne(
      sqlSelect(PosTerminalDeviceTable)
        .select([
          dCols.id,
          dCols.brandId,
          dCols.branchId,
          dCols.status,
        ])
        .whereEq(dCols.id, cmd.deviceId)
        .activeOnly()
        .compile(),
    );

    if (!device) {
      return err(new DomainError('DEVICE_NOT_FOUND', 'POS device not found.', 404));
    }

    const brandAccess = this.authz.assertBrandAccess(device.brandId, 'pos:devices:pair');
    if (!brandAccess.ok) {
      const branchAccess = this.authz.assertBranchAccess(device.branchId, 'pos:devices:pair');
      if (!branchAccess.ok) return branchAccess;
    }

    if (device.status === 'REVOKED') {
      return ok(undefined);
    }

    await this.uow.execute(
      sqlUpdate(PosTerminalDeviceTable)
        .set({
          status: 'REVOKED',
          revokedAt: new Date(),
          revokedBy: this.request.actorId,
        })
        .withAuditBump(this.request.actorId)
        .whereEq(dCols.id, device.id)
        .whereNull(dCols.deletedAt)
        .compile(),
    );

    return ok(undefined);
  }
}
