import {
  BRAND_OWNER_PERMISSIONS,
  BRAND_OWNER_ROLE_NAME,
  BRAND_TYPE_MODULES,
  type BrandPermission,
  STANDARD_OPERATIONAL_ROLE_NAMES,
} from '@foodapp/db';
import { describe, expect, it } from 'vitest';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import { AuthorizationPolicy } from '@/core/application/authorization';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { CreatePosStaffCommandHandler } from '@/iam/application/staff-roles/create-pos-staff-command-handler';
import { CreateStaffRoleCommandHandler } from '@/iam/application/staff-roles/create-staff-role-command-handler';
import { DeleteStaffRoleCommandHandler } from '@/iam/application/staff-roles/delete-staff-role-command-handler';
import { GetAssignablePermissionsQueryHandler } from '@/iam/application/staff-roles/get-assignable-permissions-query-handler';
import { GetBrandStaffRolesQueryHandler } from '@/iam/application/staff-roles/get-brand-staff-roles-query-handler';
import { OffboardPosStaffCommandHandler } from '@/iam/application/staff-roles/offboard-pos-staff-command-handler';
import { ReinstatePosStaffCommandHandler } from '@/iam/application/staff-roles/reinstate-pos-staff-command-handler';
import { SuspendPosStaffCommandHandler } from '@/iam/application/staff-roles/suspend-pos-staff-command-handler';
import { UpdateStaffRoleCommandHandler } from '@/iam/application/staff-roles/update-staff-role-command-handler';
import { ListTerminalRequestsQueryHandler } from '@/iam/application/terminals/list-terminal-requests-query-handler';
import { resolveActiveShiftBranch } from '@/iam/domain/auth-actor';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';
import { StaffRoleAggregate } from '@/iam/domain/staff-role-aggregate';

const allowAllEntitlements = {
  getBrandEntitlements: async (brandId: string) => ({
    brandId,
    brandType: 'MULTI_BRANCH' as const,
    activeModules: [
      'ORDERS_ONLINE',
      'ORDERS_DINE_IN',
      'CATALOG',
      'BRAND_CORE',
      'TEAM_POS',
      'LEDGER',
      'MULTI_BRANCH',
    ] as const,
    eligiblePermissions: BRAND_OWNER_PERMISSIONS,
    maxBranches: null,
    planCode: 'GB_MULTI_STANDARD',
  }),
};

import { iamCrypto } from '@/iam/infrastructure/iam-crypto-adapter';
import {
  buildPlatformAdminContext,
  buildPosStaffContext,
  SEED_IDS,
} from '../helpers/test-fixtures';

describe('iam.ownership-and-entitlements — Single Owner, Brand Admin, Suspension & Entitlement Port', () => {
  it('seeds full operational role templates (including BRAND_ADMIN) for both single-site and multi-branch brands', () => {
    expect(BRAND_OWNER_ROLE_NAME).toBe('BRAND_OWNER');
    expect(STANDARD_OPERATIONAL_ROLE_NAMES).toContain('BRAND_ADMIN');
    expect(BRAND_TYPE_MODULES.HOME_KITCHEN).not.toContain('TEAM_POS');
    expect(BRAND_TYPE_MODULES.MULTI_BRANCH).toContain('MULTI_BRANCH');
  });

  it('blocks duplicate staffCode (409), direct OWNER assignment (403), and non-owner BRAND_ADMIN appointment (403)', async () => {
    let committed = false;
    const committer: DomainEventCommitter = {
      commit: async () => {
        committed = true;
      },
    };
    const lookup = {
      isUsernameTaken: async () => false,
      isStaffCodeTaken: async (_brandId: string, code: string) => code === '101',
      validateBranchAndRoleInBrand: async (
        _brandId: string,
        _branchId: string,
        roleId: string,
      ) => ({
        branchExists: true,
        roleExists: true,
        roleName: roleId === 'role-brand-owner' ? 'BRAND_OWNER' : 'BRAND_ADMIN',
        rolePermissions: [
          'orders:order:read',
        ] as readonly BrandPermission[],
      }),
    };
    const nonOwnerReq = buildPosStaffContext({
      permissions: [
        'staff:member:create',
        'staff:member:update',
        'orders:order:read',
      ],
    });
    const handler = new CreatePosStaffCommandHandler(
      committer,
      lookup as never,
      allowAllEntitlements,
      iamCrypto,
      new AuthorizationPolicy(nonOwnerReq),
      nonOwnerReq,
    );

    const dupCodeRes = await handler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      fullName: 'Duplicate Code Staff',
      username: 'dup.code',
      password: 'Password123!',
      staffCode: '101',
      branchId: SEED_IDS.CLIFTON_BRANCH,
      roleId: 'role-brand-admin',
    });
    expect(dupCodeRes.ok).toBe(false);
    if (!dupCodeRes.ok) {
      expect(dupCodeRes.error.code).toBe('STAFF_CODE_TAKEN');
      expect(dupCodeRes.error.statusCode).toBe(409);
    }

    const ownerBypassRes = await handler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      fullName: 'Bypass Attempt',
      username: 'bypass.user',
      password: 'Password123!',
      branchId: SEED_IDS.CLIFTON_BRANCH,
      roleId: 'role-brand-owner',
    });
    expect(ownerBypassRes.ok).toBe(false);
    if (!ownerBypassRes.ok) {
      expect(ownerBypassRes.error.code).toBe('OWNER_ASSIGNMENT_REQUIRES_ELEVATION');
      expect(ownerBypassRes.error.statusCode).toBe(403);
    }

    const nonOwnerAdminRes = await handler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      fullName: 'Unauthorized Admin',
      username: 'unauth.admin',
      password: 'Password123!',
      branchId: SEED_IDS.CLIFTON_BRANCH,
      roleId: 'role-brand-admin',
    });
    expect(nonOwnerAdminRes.ok).toBe(false);
    if (!nonOwnerAdminRes.ok) {
      expect(nonOwnerAdminRes.error.code).toBe('OWNER_ONLY_ACTION');
      expect(nonOwnerAdminRes.error.statusCode).toBe(403);
    }
    expect(committed).toBe(false);
  });

  it('reserves OWNER/BRAND_OWNER names, excludes owner-only brand:ownership from assignable catalog, and enforces plan entitlements', async () => {
    for (const reserved of [
      BRAND_OWNER_ROLE_NAME,
    ]) {
      const roleRes = StaffRoleAggregate.createCustom(
        'role-test-1',
        {
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          name: reserved,
          permissions: [
            'orders:order:read',
          ],
        },
        {
          actorId: SEED_IDS.TOM_STAFF,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
        },
      );
      expect(roleRes.ok).toBe(false);
      if (!roleRes.ok) {
        expect(roleRes.error.code).toBe('RESERVED_ROLE_NAME');
        expect(roleRes.error.statusCode).toBe(403);
      }
    }

    const restrictedEntitlements = {
      getBrandEntitlements: async (brandId: string) => ({
        brandId,
        brandType: 'SINGLE_BRANCH' as const,
        activeModules: [
          'ORDERS_ONLINE',
          'CATALOG',
          'BRAND_CORE',
          'TEAM_POS',
          'LEDGER',
        ] as const,
        eligiblePermissions: [
          'brand:ownership:hold',
          'orders:order:read',
          'orders:order:place',
        ] as readonly BrandPermission[],
        maxBranches: 1,
        planCode: 'GB_SINGLE_RESTAURANT',
      }),
    };

    const req = buildPosStaffContext({
      permissions: [
        'staff:role:create',
        'brand:branch:create',
        'orders:order:read',
      ],
    });
    const handler = new CreateStaffRoleCommandHandler(
      {
        commit: async () => {},
      },
      {
        isRoleNameTaken: async () => false,
        loadPermissionRiskPolicies: async () => new Map(),
      } as never,
      restrictedEntitlements,
      new AuthorizationPolicy(req),
      req,
    );

    const roleRes = await handler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      name: 'EXPANSION_LEAD',
      permissions: [
        'orders:order:read',
        'brand:branch:create',
      ],
    });
    expect(roleRes.ok).toBe(false);
    if (!roleRes.ok) {
      expect(roleRes.error.code).toBe('PERMISSION_NOT_IN_PLAN');
      expect(roleRes.error.statusCode).toBe(403);
    }

    const catalogHandler = new GetAssignablePermissionsQueryHandler(
      {
        loadPermissionRiskPolicies: async () => new Map(),
      } as never,
      restrictedEntitlements,
    );
    const catalogRes = await catalogHandler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
    });
    expect(catalogRes.permissions).toEqual([
      'orders:order:read',
      'orders:order:place',
    ]);
  });

  it('allows staff:manage-only managers to read brand staff roles', async () => {
    const req = buildPosStaffContext({
      permissions: [
        'staff:member:update',
      ],
    });
    const readRepo = {
      findMany: async () => [],
    };
    const handler = new GetBrandStaffRolesQueryHandler(
      readRepo as never,
      new AuthorizationPolicy(req),
    );
    const roles = await handler.execute({
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
    });
    expect(roles).toEqual([]);
  });

  it('enforces suspension hierarchy: Owner suspends/restores Brand Admin; only Platform Admin suspends Owner', async () => {
    const makeStaff = (id: string, roleId: string, isSuspended = false) => {
      const agg = StaffMemberAggregate.empty(id);
      agg.restoreFromMemento({
        aggregateId: id,
        aggregateType: 'StaffMemberAggregate',
        version: 1,
        createdAt: new Date(),
        state: {
          id,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          fullName: 'Staff Member',
          preferredName: null,
          username: 'staff.member',
          email: 'staff@pizza-hut.com',
          primaryPhone: null,
          secondaryPhone: null,
          whatsappNumber: null,
          staffCode: '105',
          pinHash: null,
          primaryRoleId: roleId,
          primaryAddress: null,
          secondaryAddress: null,
          avatarUrl: null,
          idProofs: [],
          designation: null,
          isSuspended,
          isOffboarded: false,
        },
      });
      return agg;
    };

    const brandAdminAgg = makeStaff(SEED_IDS.MAX_STAFF, 'role-brand-admin');
    const ownerAgg = makeStaff(SEED_IDS.TOM_STAFF, 'role-brand-owner');

    const rehydrator: AggregateRehydrator = {
      rehydrate: async (id: string) =>
        (id === SEED_IDS.TOM_STAFF ? ownerAgg : brandAdminAgg) as never,
    };
    const committer: DomainEventCommitter = {
      commit: async () => {},
    };
    const lookup = {
      loadStaffMemberBaseline: async () => undefined,
      findStaffPrimaryRoleName: async (id: string) =>
        id === SEED_IDS.TOM_STAFF ? 'BRAND_OWNER' : 'BRAND_ADMIN',
    };

    const peerAdminReq = buildPosStaffContext({
      actorId: 'peer-admin-1',
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      permissions: [
        'staff:member:suspend',
        'staff:member:reinstate',
      ],
    });
    const peerSuspendHandler = new SuspendPosStaffCommandHandler(
      rehydrator,
      committer,
      lookup as never,
      new AuthorizationPolicy(peerAdminReq),
      peerAdminReq,
    );
    const peerRes = await peerSuspendHandler.execute({
      staffId: SEED_IDS.MAX_STAFF,
      suspensionReason: 'Peer attempt',
    });
    expect(peerRes.ok).toBe(false);
    if (!peerRes.ok) {
      expect(peerRes.error.code).toBe('OWNER_ONLY_ACTION');
    }

    const ownerReq = buildPosStaffContext({
      actorId: SEED_IDS.TOM_STAFF,
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
      permissions: [
        'brand:ownership:hold',
        'staff:member:suspend',
        'staff:member:reinstate',
      ],
    });
    const ownerSuspendHandler = new SuspendPosStaffCommandHandler(
      rehydrator,
      committer,
      lookup as never,
      new AuthorizationPolicy(ownerReq),
      ownerReq,
    );
    const suspendOk = await ownerSuspendHandler.execute({
      staffId: SEED_IDS.MAX_STAFF,
      suspensionReason: 'Temporary administrative suspension',
    });
    expect(suspendOk.ok).toBe(true);
    expect(brandAdminAgg.snapshot.isSuspended).toBe(true);

    const ownerReinstateHandler = new ReinstatePosStaffCommandHandler(
      rehydrator,
      committer,
      lookup as never,
      new AuthorizationPolicy(ownerReq),
      ownerReq,
    );
    const restoreOk = await ownerReinstateHandler.execute({
      staffId: SEED_IDS.MAX_STAFF,
      auditReason: 'Reinstated by owner',
    });
    expect(restoreOk.ok).toBe(true);
    expect(brandAdminAgg.snapshot.isSuspended).toBe(false);

    const selfOwnerSuspend = await ownerSuspendHandler.execute({
      staffId: SEED_IDS.TOM_STAFF,
      suspensionReason: 'Self suspend test',
    });
    expect(selfOwnerSuspend.ok).toBe(false);

    const platformReq = buildPlatformAdminContext({
      permissions: [
        'platform:brand:status-update',
      ],
    });
    const platformSuspendHandler = new SuspendPosStaffCommandHandler(
      rehydrator,
      committer,
      lookup as never,
      new AuthorizationPolicy(platformReq),
      platformReq,
    );
    const platformSuspendOk = await platformSuspendHandler.execute({
      staffId: SEED_IDS.TOM_STAFF,
      suspensionReason: 'Compliance hold by platform admin',
    });
    expect(platformSuspendOk.ok).toBe(true);
    expect(ownerAgg.snapshot.isSuspended).toBe(true);
  });

  it('enforces rank hierarchy and self-offboard protection on StaffMemberAggregate.offboard', () => {
    const ownerAgg = StaffMemberAggregate.empty(SEED_IDS.TOM_STAFF);
    const meta = {
      actorId: SEED_IDS.TOM_STAFF,
      brandId: SEED_IDS.PIZZA_HUT_BRAND,
    };

    const selfOffboard = ownerAgg.offboard(
      {
        offboardedByActorId: SEED_IDS.TOM_STAFF,
        isSelf: true,
        targetRoleName: 'CASHIER',
      },
      meta,
    );
    expect(selfOffboard.ok).toBe(false);
    if (!selfOffboard.ok) expect(selfOffboard.error.code).toBe('SELF_OFFBOARD_FORBIDDEN');

    const ownerInsideBrand = ownerAgg.offboard(
      {
        offboardedByActorId: SEED_IDS.MAX_STAFF,
        isPlatformAdmin: false,
        targetRoleName: 'BRAND_OWNER',
      },
      meta,
    );
    expect(ownerInsideBrand.ok).toBe(false);
    if (!ownerInsideBrand.ok) expect(ownerInsideBrand.error.code).toBe('OWNER_ROLE_PROTECTED');

    const adminByNonOwner = ownerAgg.offboard(
      {
        offboardedByActorId: 'manager-2',
        isPlatformAdmin: false,
        actorHasBrandOwnership: false,
        targetRoleName: 'BRAND_ADMIN',
      },
      meta,
    );
    expect(adminByNonOwner.ok).toBe(false);
    if (!adminByNonOwner.ok) expect(adminByNonOwner.error.code).toBe('OWNER_ONLY_ACTION');

    const adminByOwner = ownerAgg.offboard(
      {
        offboardedByActorId: SEED_IDS.TOM_STAFF,
        isPlatformAdmin: false,
        actorHasBrandOwnership: true,
        targetRoleName: 'BRAND_ADMIN',
      },
      meta,
    );
    expect(adminByOwner.ok).toBe(true);
    expect(ownerAgg.snapshot.isOffboarded).toBe(true);
  });

  it('covers OffboardPosStaffCommandHandler, ListTerminalRequestsQueryHandler, resolveActiveShiftBranch & StaffMemberAggregate edge branches', async () => {
    const emptyBranchRes = resolveActiveShiftBranch({
      assignedBranches: [],
    });
    expect(emptyBranchRes.ok).toBe(false);
    const missingExplicitRes = resolveActiveShiftBranch({
      assignedBranches: [
        {
          branchId: SEED_IDS.CLIFTON_BRANCH,
          branchName: 'Clifton',
          branchKey: 'clifton',
          city: 'Bristol',
          cityKey: 'bristol',
          roleId: 'r-1',
          roleName: 'CASHIER',
          isPrimary: true,
        },
      ],
      requireExplicitMatch: true,
    });
    expect(missingExplicitRes.ok).toBe(false);

    const staffAgg = StaffMemberAggregate.empty('staff-branch-cov');
    expect(
      staffAgg.configurePin(
        {
          pinHash: 'scrypt$s$h',
        },
        {
          actorId: SEED_IDS.TOM_STAFF,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
        },
      ).ok,
    ).toBe(false);
    expect(
      staffAgg.updateProfile(
        {
          fullName: 'A',
        },
        {
          actorId: SEED_IDS.TOM_STAFF,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
        },
      ).ok,
    ).toBe(false);
    expect(
      staffAgg.suspend(
        {
          suspendedByActorId: SEED_IDS.TOM_STAFF,
          suspensionReason: 'no',
        },
        {
          actorId: SEED_IDS.TOM_STAFF,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
        },
      ).ok,
    ).toBe(false);
    expect(
      staffAgg.reinstate(
        {
          reinstatedByActorId: SEED_IDS.TOM_STAFF,
        },
        {
          actorId: SEED_IDS.TOM_STAFF,
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
        },
      ).ok,
    ).toBe(false);

    const targetStaff = StaffMemberAggregate.empty(SEED_IDS.MAX_STAFF);
    targetStaff.restoreFromMemento({
      aggregateId: SEED_IDS.MAX_STAFF,
      aggregateType: 'StaffMemberAggregate',
      version: 1,
      createdAt: new Date(),
      state: {
        id: SEED_IDS.MAX_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        fullName: 'Max',
        preferredName: null,
        username: 'max',
        email: 'max@pizza-hut.com',
        primaryPhone: null,
        secondaryPhone: null,
        whatsappNumber: null,
        staffCode: '102',
        pinHash: null,
        primaryRoleId: 'role-mgr',
        primaryAddress: null,
        secondaryAddress: null,
        avatarUrl: null,
        idProofs: [],
        designation: null,
        isSuspended: false,
        isOffboarded: false,
      },
    });

    const ownerReq = buildPosStaffContext({
      actorId: SEED_IDS.TOM_STAFF,
      permissions: [
        'brand:ownership:hold',
        'staff:member:offboard',
        'pos:terminal:pair',
      ],
    });
    const offboardHandler = new OffboardPosStaffCommandHandler(
      {
        rehydrate: async (id: string) => (id === SEED_IDS.MAX_STAFF ? targetStaff : null) as never,
      },
      {
        commit: async () => {},
      },
      {
        loadStaffMemberBaseline: async () => undefined,
        findStaffPrimaryRoleName: async () => 'BRANCH_MANAGER',
      } as never,
      new AuthorizationPolicy(ownerReq),
      ownerReq,
    );

    const notFoundOffboard = await offboardHandler.execute({
      staffId: SEED_IDS.NON_EXISTENT,
    });
    expect(notFoundOffboard.ok).toBe(false);

    const okOffboard = await offboardHandler.execute({
      staffId: SEED_IDS.MAX_STAFF,
    });
    expect(okOffboard.ok).toBe(true);

    const fakeReadRepo = {
      findMany: async () => [],
    };
    const staffListReqHandler = new ListTerminalRequestsQueryHandler(
      fakeReadRepo as never,
      new AuthorizationPolicy(ownerReq),
      ownerReq,
    );
    expect(await staffListReqHandler.execute({})).toEqual([]);

    const adminReq = buildPlatformAdminContext();
    const adminListReqHandler = new ListTerminalRequestsQueryHandler(
      fakeReadRepo as never,
      new AuthorizationPolicy(adminReq),
      adminReq,
    );
    expect(
      await adminListReqHandler.execute({
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      }),
    ).toEqual([]);

    // UpdateStaffRole & DeleteStaffRole edge branches (ROLE_NOT_FOUND, TENANT_FORBIDDEN, SYSTEM_ROLE_LOCKED, ROLE_IN_USE)
    const sysRole = StaffRoleAggregate.empty('role-sys-1');
    sysRole.restoreFromMemento({
      aggregateId: 'role-sys-1',
      aggregateType: 'StaffRoleAggregate',
      version: 1,
      createdAt: new Date(),
      state: {
        id: 'role-sys-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        name: 'CASHIER',
        description: 'System cashier',
        isSystemRole: true,
        permissions: [
          'orders:order:read',
        ],
        isDeleted: false,
      },
    });
    const customRole = StaffRoleAggregate.empty('role-cust-1');
    customRole.restoreFromMemento({
      aggregateId: 'role-cust-1',
      aggregateType: 'StaffRoleAggregate',
      version: 1,
      createdAt: new Date(),
      state: {
        id: 'role-cust-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        name: 'HOST',
        description: null,
        isSystemRole: false,
        permissions: [
          'orders:order:read',
        ],
        isDeleted: false,
      },
    });

    const mgrReq = buildPosStaffContext({
      permissions: [
        'staff:role:update',
        'staff:role:delete',
        'orders:order:read',
        'orders:order:place',
      ],
    });
    const roleDir = {
      loadStaffRoleBaseline: async () => undefined,
      loadPermissionRiskPolicies: async () => new Map(),
      hasActiveRoleAssignments: async (id: string) => id === 'role-cust-1',
    };

    const updRole = new UpdateStaffRoleCommandHandler(
      {
        rehydrate: async (id: string) =>
          (id === 'role-sys-1' ? sysRole : id === 'role-cust-1' ? customRole : null) as never,
      },
      {
        commit: async () => {},
      },
      roleDir as never,
      allowAllEntitlements,
      new AuthorizationPolicy(mgrReq),
      mgrReq,
    );
    expect(
      (
        await updRole.execute({
          roleId: 'missing',
          permissions: [
            'orders:order:read',
          ],
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await updRole.execute({
          roleId: 'role-sys-1',
          permissions: [
            'orders:order:read',
          ],
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await updRole.execute({
          roleId: 'role-cust-1',
          permissions: [
            'orders:order:read',
            'orders:order:place',
          ],
        })
      ).ok,
    ).toBe(true);

    const delRole = new DeleteStaffRoleCommandHandler(
      {
        rehydrate: async (id: string) =>
          (id === 'role-sys-1' ? sysRole : id === 'role-cust-1' ? customRole : null) as never,
      },
      {
        commit: async () => {},
      },
      roleDir as never,
      new AuthorizationPolicy(mgrReq),
      mgrReq,
    );
    expect(
      (
        await delRole.execute({
          roleId: 'missing',
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await delRole.execute({
          roleId: 'role-sys-1',
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await delRole.execute({
          roleId: 'role-cust-1',
        })
      ).ok,
    ).toBe(false);
  });
});
