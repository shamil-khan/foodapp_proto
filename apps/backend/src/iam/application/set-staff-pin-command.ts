import {
  BrandStaffTable,
  type redisClient,
  sqlSelect,
  sqlUpdate,
  type UnitOfWork,
} from '@foodapp/db';
import type { AuthorizationPolicy, RequestContext } from '@/core/application/authorization';
import type { Command, CommandHandler } from '@/core/application/cqrs';
import { DomainError, err, ok, type Result } from '@/core/domain/result';
import { hashNumericPin, validateNumericPin, validateStaffCode } from '@/iam/domain/device-pairing';

type RedisClientType = typeof redisClient;

export interface SetStaffPinCommand
  extends Command<
    Result<{
      readonly staffId: string;
      readonly staffCode: string;
    }>
  > {
  readonly staffId: string;
  readonly staffCode?: string;
  readonly pin: string;
}

export class SetStaffPinHandler
  implements
    CommandHandler<
      SetStaffPinCommand,
      Result<{
        readonly staffId: string;
        readonly staffCode: string;
      }>
    >
{
  private readonly uow: UnitOfWork;
  private readonly authz: AuthorizationPolicy;
  private readonly request: RequestContext;
  private readonly redis: RedisClientType;

  constructor(
    uow: UnitOfWork,
    authz: AuthorizationPolicy,
    request: RequestContext,
    redis: RedisClientType,
  ) {
    this.uow = uow;
    this.authz = authz;
    this.request = request;
    this.redis = redis;
  }

  private async resolveTargetStaffCode(
    staff: {
      readonly id: string;
      readonly brandId: string;
      readonly staffCode: string | null;
    },
    requestedCode: string | undefined,
    isSelf: boolean,
  ): Promise<Result<string>> {
    if (requestedCode === undefined) {
      if (!staff.staffCode) {
        return err(
          new DomainError(
            'MISSING_STAFF_CODE',
            'A numeric staffCode (e.g., 101) is required before setting a PIN.',
            400,
          ),
        );
      }
      return ok(staff.staffCode);
    }

    if (isSelf && !this.authz.hasPermission('staff:manage')) {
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

    const sCols = BrandStaffTable.cols;
    const conflict = await this.uow.queryOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
        ])
        .whereEq(sCols.brandId, staff.brandId)
        .whereEq(sCols.staffCode, codeRes.value)
        .activeOnly()
        .compile(),
    );
    if (conflict && conflict.id !== staff.id) {
      return err(
        new DomainError(
          'STAFF_CODE_TAKEN',
          `Staff code "${codeRes.value}" is already assigned to another staff member.`,
          409,
        ),
      );
    }

    return ok(codeRes.value);
  }

  async execute(cmd: SetStaffPinCommand): Promise<
    Result<{
      readonly staffId: string;
      readonly staffCode: string;
    }>
  > {
    const pinRes = validateNumericPin(cmd.pin);
    if (!pinRes.ok) return pinRes;

    const sCols = BrandStaffTable.cols;
    const staff = await this.uow.queryOne(
      sqlSelect(BrandStaffTable)
        .select([
          sCols.id,
          sCols.brandId,
          sCols.staffCode,
        ])
        .whereEq(sCols.id, cmd.staffId)
        .activeOnly()
        .compile(),
    );
    if (!staff) {
      return err(new DomainError('STAFF_NOT_FOUND', 'Staff member not found.', 404));
    }

    const isSelf = this.request.actorSource === 'POS_STAFF' && this.request.actorId === staff.id;
    if (!isSelf) {
      const access = this.authz.assertBrandAccess(staff.brandId, 'staff:manage');
      if (!access.ok) return access;
    }

    const codeRes = await this.resolveTargetStaffCode(staff, cmd.staffCode, isSelf);
    if (!codeRes.ok) return codeRes;

    await this.uow.execute(
      sqlUpdate(BrandStaffTable)
        .set({
          staffCode: codeRes.value,
          pinHash: hashNumericPin(pinRes.value),
        })
        .withAuditBump(this.request.actorId)
        .whereEq(sCols.id, staff.id)
        .whereNull(sCols.deletedAt)
        .compile(),
    );

    if (!this.redis.isOpen) {
      await this.redis.connect();
    }
    await this.redis.del(`pos:pin:attempts:${staff.brandId}:${codeRes.value}`);

    return ok({
      staffId: staff.id,
      staffCode: codeRes.value,
    });
  }
}
