import {
  BrandStaffTable,
  type BrandType,
  ProcessedEventTable,
  resolveEligiblePermissionsForBrand,
  StaffBranchAssignmentTable,
  StaffRolePermissionTable,
  StaffRoleTable,
  SYSTEM_ROLE_DEFINITIONS,
  type SystemRoleName,
  sqlDelete,
  sqlInsert,
  sqlSelect,
  type UnitOfWork,
} from '@foodapp/db';
import { consumerScopedEventId } from '@/core/domain/domain-event';
import type { BrandOnboardingRepository } from '@/iam/application/contracts/brand-onboarding-repository';

// Persistence adapter for BrandRegistered IAM role/owner bootstrap and compensating rollback purges
export class BrandOnboardingAdapter implements BrandOnboardingRepository {
  private readonly uow: UnitOfWork;

  constructor(uow: UnitOfWork) {
    this.uow = uow;
  }

  // Atomically claims a BrandRegistered event (scoped to consumer) and seeds system roles + owner staff
  async createRolesAndOwner(params: {
    readonly eventId: string;
    readonly brandId: string;
    readonly branchId: string;
    readonly brandType: BrandType;
    readonly enableCustomerDiscounts: boolean;
    readonly rolesToSeed: readonly SystemRoleName[];
    readonly ownerRoleName: SystemRoleName;
    readonly ownerStaffId: string;
    readonly ownerName: string;
    readonly ownerEmail: string;
    readonly ownerPhone?: string;
    readonly ownerPasswordHash: string;
    readonly actorId: string;
  }): Promise<string | null> {
    const pCols = ProcessedEventTable.cols;
    const srCols = StaffRoleTable.cols;
    const scopedClaimId = consumerScopedEventId(params.eventId, 'BrandOnboardingEventHandler');

    return await this.uow.transaction(async (tx) => {
      const claimRow = await tx.queryOne(
        sqlInsert(ProcessedEventTable)
          .values({
            eventId: scopedClaimId,
            consumerName: 'BrandOnboardingEventHandler',
          })
          .onConflictDoNothing([
            pCols.eventId,
          ])
          .returning([
            pCols.eventId,
          ])
          .compile(),
      );
      if (!claimRow) return null;

      let ownerRoleId = '';
      for (const roleName of params.rolesToSeed) {
        const def = SYSTEM_ROLE_DEFINITIONS[roleName];
        const roleRow = await tx.queryOne(
          sqlInsert(StaffRoleTable)
            .values({
              brandId: params.brandId,
              name: roleName,
              description: def.description,
              isSystemRole: true,
              createdBy: params.actorId,
              updatedBy: params.actorId,
            })
            .returning([
              srCols.id,
            ])
            .compile(),
        );
        const createdRoleId = roleRow?.id;
        if (!createdRoleId) {
          throw new Error(`Failed to seed role ${roleName}`);
        }
        if (roleName === params.ownerRoleName) {
          ownerRoleId = createdRoleId;
        }

        const eligibleSet = new Set<string>(
          resolveEligiblePermissionsForBrand(params.brandType, [], params.enableCustomerDiscounts),
        );
        const filteredPerms = def.permissions.filter((p) => eligibleSet.has(p));
        for (const perm of filteredPerms) {
          await tx.execute(
            sqlInsert(StaffRolePermissionTable)
              .values({
                staffRoleId: createdRoleId,
                permission: perm,
                createdBy: params.actorId,
                updatedBy: params.actorId,
              })
              .compile(),
          );
        }
      }

      await tx.execute(
        sqlInsert(BrandStaffTable)
          .values({
            id: params.ownerStaffId,
            brandId: params.brandId,
            staffCode: '101',
            email: params.ownerEmail,
            username: params.ownerEmail.split('@')[0]?.toLowerCase() ?? 'owner',
            primaryPhone: params.ownerPhone ?? null,
            phoneVerified: false,
            passwordHash: params.ownerPasswordHash,
            fullName: params.ownerName,
            roleId: ownerRoleId,
            createdBy: params.actorId,
            updatedBy: params.actorId,
          })
          .compile(),
      );

      await tx.execute(
        sqlInsert(StaffBranchAssignmentTable)
          .values({
            staffId: params.ownerStaffId,
            branchId: params.branchId,
            staffRoleId: ownerRoleId,
            isPrimary: true,
            createdBy: params.actorId,
            updatedBy: params.actorId,
          })
          .compile(),
      );

      return ownerRoleId;
    });
  }

  // Compensating rollback purge removing seeded IAM rows using type-safe sqlDelete
  async deleteRolesAndOwner(brandId: string, ownerStaffId: string): Promise<void> {
    const aCols = StaffBranchAssignmentTable.cols;
    const sCols = BrandStaffTable.cols;
    const pCols = StaffRolePermissionTable.cols;
    const rCols = StaffRoleTable.cols;

    await this.uow.transaction(async (tx) => {
      await tx.execute(
        sqlDelete(StaffBranchAssignmentTable).whereEq(aCols.staffId, ownerStaffId).compile(),
      );
      await tx.execute(sqlDelete(BrandStaffTable).whereEq(sCols.brandId, brandId).compile());

      const brandRoles = await tx.queryMany(
        sqlSelect(StaffRoleTable)
          .select([
            rCols.id,
          ])
          .whereEq(rCols.brandId, brandId)
          .compile(),
      );
      const roleIds = brandRoles.map((r) => r.id);
      if (roleIds.length > 0) {
        await tx.execute(
          sqlDelete(StaffRolePermissionTable).whereIn(pCols.staffRoleId, roleIds).compile(),
        );
      }

      await tx.execute(sqlDelete(StaffRoleTable).whereEq(rCols.brandId, brandId).compile());
    });
  }
}
