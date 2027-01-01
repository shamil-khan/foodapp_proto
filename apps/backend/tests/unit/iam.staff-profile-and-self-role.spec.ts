import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createFileStoragePort,
  LocalDiskStorageAdapter,
  readStorageEnvironmentOptions,
  S3CompatibleStorageAdapter,
  type S3TransportClient,
} from '@/config/storage';
import type { AggregateRehydrator } from '@/core/application/aggregate-rehydrator';
import { AuthorizationPolicy } from '@/core/application/authorization';
import type { DomainEventCommitter } from '@/core/application/domain-event-committer';
import { PosStaffProfileUpdatedEventHandler } from '@/iam/application/events/pos-staff-profile-updated-event-handler';
import { AssignStaffBranchAccessCommandHandler } from '@/iam/application/staff-roles/assign-staff-branch-access-command-handler';
import { UpdatePosStaffProfileCommandHandler } from '@/iam/application/staff-roles/update-pos-staff-profile-command-handler';
import { normalizeStaffIdProofs } from '@/iam/domain/staff-access-policy';
import { StaffMemberAggregate } from '@/iam/domain/staff-member-aggregate';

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
    eligiblePermissions: [] as const,
    maxBranches: null,
    planCode: 'GB_MULTI_STANDARD',
  }),
};

import { iamCrypto } from '@/iam/infrastructure/iam-crypto-adapter';
import { createFakeUnitOfWork } from '../helpers/fake-uow';
import { buildPosStaffContext, SEED_IDS } from '../helpers/test-fixtures';

describe('iam.staff-profile-and-self-role — Profile/ID Proofs, Single-Slot Patch, Storage Strategies & Owner Guard', () => {
  it('provisions StaffMemberAggregate and updates only a single ID proof slot without disturbing existing slots', () => {
    const provRes = StaffMemberAggregate.provision(
      'staff-doc-1',
      {
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        fullName: 'Ayesha Khan',
        preferredName: 'Ayesha',
        username: 'ayesha.k',
        email: 'ayesha@example.com',
        primaryPhone: '+92-300-1234567',
        secondaryPhone: '+92-321-7654321',
        whatsappNumber: '+92-300-1234567',
        passwordHash: iamCrypto.hashStaffPassword('Password123!'),
        branchId: SEED_IDS.CLIFTON_BRANCH,
        roleId: 'role-cashier',
        primaryAddress: 'Block 4, Gulshan-e-Iqbal, Karachi',
        secondaryAddress: 'House 12, Clifton, Karachi',
        avatarUrl: '/uploads/staff/ayesha.jpg',
        idProofs: [
          {
            name: 'CNIC Front & Back',
            value: '/uploads/staff/cnic-1.pdf',
          },
          {
            name: 'UK NI Number',
            value: 'QQ 12 34 56 C',
          },
        ],
        designation: 'Head Chef',
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    );

    expect(provRes.ok).toBe(true);
    if (!provRes.ok) return;

    // Sparse positional update: touch ONLY slot index 2 (3rd ID proof) while leaving slots 0, 1, 3, 4 untouched
    const updRes = provRes.value.updateProfile(
      {
        preferredName: 'Ash',
        idProofs: [
          undefined,
          undefined,
          {
            name: 'Passport Copy',
            value: '/uploads/staff/passport-1.pdf',
          },
        ],
        designation: 'Executive Chef',
      },
      {
        actorId: SEED_IDS.TOM_STAFF,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
      },
    );

    expect(updRes.ok).toBe(true);

    const events = provRes.value.pullDomainEvents();
    const rehydrated = StaffMemberAggregate.empty('staff-doc-1');
    rehydrated.loadFromHistory(events);

    expect(rehydrated.snapshot.fullName).toBe('Ayesha Khan');
    expect(rehydrated.snapshot.preferredName).toBe('Ash');
    expect(rehydrated.snapshot.primaryPhone).toBe('+92-300-1234567');
    expect(rehydrated.snapshot.secondaryPhone).toBe('+92-321-7654321');
    expect(rehydrated.snapshot.whatsappNumber).toBe('+92-300-1234567');
    expect(rehydrated.snapshot.primaryAddress).toBe('Block 4, Gulshan-e-Iqbal, Karachi');
    expect(rehydrated.snapshot.secondaryAddress).toBe('House 12, Clifton, Karachi');
    expect(rehydrated.snapshot.idProofs).toEqual([
      {
        name: 'CNIC Front & Back',
        value: '/uploads/staff/cnic-1.pdf',
      },
      {
        name: 'UK NI Number',
        value: 'QQ 12 34 56 C',
      },
      {
        name: 'Passport Copy',
        value: '/uploads/staff/passport-1.pdf',
      },
      {
        name: null,
        value: null,
      },
      {
        name: null,
        value: null,
      },
    ]);
    expect(rehydrated.snapshot.designation).toBe('Executive Chef');
  });

  it('projects PosStaffProfileUpdated idempotently once per consumerScopedEventId', async () => {
    const claimed = new Set<string>();
    let writes = 0;
    const uow = createFakeUnitOfWork({
      queryOne: async (compiled) => {
        if (compiled.text.includes('"ProcessedEvent"')) {
          const id = String(compiled.params?.[0] ?? '');
          if (claimed.has(id)) return null;
          claimed.add(id);
          return {
            eventId: id,
          };
        }
        return null;
      },
      execute: async () => {
        writes += 1;
        return 1;
      },
    });

    const handler = new PosStaffProfileUpdatedEventHandler(uow);
    const event = {
      eventId: 'evt-prof-1',
      aggregateId: 'staff-doc-1',
      aggregateType: 'StaffMemberAggregate',
      eventType: 'PosStaffProfileUpdated',
      version: 2,
      occurredAt: new Date(),
      payload: {
        staffId: 'staff-doc-1',
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        fullName: 'Ayesha Khan',
        preferredName: 'Ash',
        email: 'ayesha@example.com',
        primaryPhone: '+92-300-1234567',
        secondaryPhone: null,
        whatsappNumber: '+92-300-1234567',
        primaryAddress: 'Karachi',
        secondaryAddress: null,
        avatarUrl: '/uploads/staff/ayesha.jpg',
        idProofs: normalizeStaffIdProofs([
          {
            name: 'CNIC',
            value: '/uploads/staff/cnic.pdf',
          },
        ]),
        designation: 'Executive Chef',
      },
      metadata: {
        actorId: SEED_IDS.TOM_STAFF,
      },
    };

    await handler.execute(event);
    await handler.execute(event);
    expect(writes).toBe(1);
  });

  it('allows self-profile edit, cleans up replaced files, and blocks self-role modification (403)', async () => {
    const selfId = 'staff-manager-1';
    const staff = StaffMemberAggregate.empty(selfId);
    staff.restoreFromMemento({
      aggregateId: selfId,
      aggregateType: 'StaffMemberAggregate',
      version: 1,
      createdAt: new Date(),
      state: {
        id: selfId,
        brandId: SEED_IDS.PIZZA_HUT_BRAND,
        fullName: 'Manager Sam',
        preferredName: 'Sam',
        username: 'sam',
        email: 'sam@example.com',
        primaryPhone: null,
        secondaryPhone: null,
        whatsappNumber: null,
        staffCode: '105',
        pinHash: null,
        primaryRoleId: 'role-mgr',
        primaryAddress: null,
        secondaryAddress: null,
        avatarUrl: '/uploads/staff/old-avatar.jpg',
        idProofs: normalizeStaffIdProofs([
          {
            name: 'Passport',
            value: '/uploads/staff/old-passport.pdf',
          },
        ]),
        designation: 'Floor Manager',
        isSuspended: false,
        isOffboarded: false,
      },
    });

    const deletedUrls: string[] = [];
    const fakeStorage = {
      driver: 'local' as const,
      uploadStaffFile: async () => ({
        ok: true as const,
        value: {
          url: '/uploads/staff/new.jpg',
          fileName: 'new.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 10,
        },
      }),
      deleteStaffFile: async (url: string | null | undefined) => {
        if (url) deletedUrls.push(url);
      },
      mountHttpRoutes: () => {},
    };

    const fakeRehydrator: AggregateRehydrator = {
      rehydrate: async () => staff as never,
    };

    const fakeCommitter: DomainEventCommitter = {
      commit: async () => {},
    };

    const fakeLookup = {
      loadStaffMemberBaseline: async () => undefined,
      findStaffPrimaryRoleName: async () => 'BRANCH_MANAGER',
      loadPermissionRiskPolicies: async () => new Map(),
      validateBranchAndRoleInBrand: async () => ({
        branchExists: true,
        roleExists: true,
        roleName: 'STAFF',
        rolePermissions: [
          'orders:order:read',
        ],
      }),
    };

    const req = buildPosStaffContext({
      actorId: selfId,
      permissions: [
        'staff:member:update',
      ],
    });

    const authz = new AuthorizationPolicy(req);
    const profileHandler = new UpdatePosStaffProfileCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      fakeLookup as never,
      fakeStorage,
      authz,
      req,
    );

    const profRes = await profileHandler.execute({
      staffId: selfId,
      primaryPhone: '+44-7700-900111',
      avatarUrl: '/uploads/staff/new-avatar.jpg',
    });

    expect(profRes.ok).toBe(true);
    expect(deletedUrls).toEqual([
      '/uploads/staff/old-avatar.jpg',
    ]);

    const accessHandler = new AssignStaffBranchAccessCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      fakeLookup as never,
      allowAllEntitlements,
      authz,
      req,
    );

    const selfRoleRes = await accessHandler.execute({
      staffId: selfId,
      branchId: SEED_IDS.CLIFTON_BRANCH,
      roleId: 'role-staff',
    });

    expect(selfRoleRes.ok).toBe(false);
    if (!selfRoleRes.ok) {
      expect(selfRoleRes.error.code).toBe('SELF_ACCESS_MODIFICATION_FORBIDDEN');
      expect(selfRoleRes.error.statusCode).toBe(403);
    }

    const otherManagerReq = buildPosStaffContext({
      actorId: 'other-manager-99',
      permissions: [
        'staff:member:update',
      ],
    });

    const ownerLookup = {
      ...fakeLookup,
      findStaffPrimaryRoleName: async () => 'BRAND_OWNER',
    };

    const ownerGuardHandler = new AssignStaffBranchAccessCommandHandler(
      fakeRehydrator,
      fakeCommitter,
      ownerLookup as never,
      allowAllEntitlements,
      new AuthorizationPolicy(otherManagerReq),
      otherManagerReq,
    );

    const ownerDowngradeRes = await ownerGuardHandler.execute({
      staffId: selfId,
      branchId: SEED_IDS.CLIFTON_BRANCH,
      roleId: 'role-staff',
    });

    expect(ownerDowngradeRes.ok).toBe(false);
    if (!ownerDowngradeRes.ok) {
      expect(ownerDowngradeRes.error.code).toBe('OWNER_ROLE_PROTECTED');
      expect(ownerDowngradeRes.error.statusCode).toBe(403);
    }
  });

  it('exercises LocalDiskStorageAdapter, S3CompatibleStorageAdapter (Fake S3) and createFileStoragePort factory', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'foodapp-storage-test-'));
    try {
      const localAdapter = new LocalDiskStorageAdapter({
        localRootDir: tmpDir,
        localPublicPrefix: '/uploads',
        staffSubdir: 'staff',
      });

      expect(localAdapter.driver).toBe('local');
      expect(localAdapter.resolvePublicUrl('doc 1.pdf')).toBe('/uploads/staff/doc%201.pdf');

      const badFile = new File(
        [
          'virus',
        ],
        'payload.exe',
        {
          type: 'application/octet-stream',
        },
      );

      const badRes = await localAdapter.uploadStaffFile(badFile);
      expect(badRes.ok).toBe(false);
      if (!badRes.ok) {
        expect(badRes.error.code).toBe('UNSUPPORTED_FILE_TYPE');
      }

      const validFile = new File(
        [
          'pdf-bytes',
        ],
        'cnic.pdf',
        {
          type: 'application/pdf',
        },
      );

      const saved = await localAdapter.uploadStaffFile(validFile);
      expect(saved.ok).toBe(true);
      if (saved.ok) {
        await localAdapter.deleteStaffFile(saved.value.url);
      }

      const uploadedKeys: string[] = [];
      const deletedKeys: string[] = [];
      const fakeS3Transport: S3TransportClient = {
        putObject: async (params) => {
          uploadedKeys.push(`${params.bucket}/${params.key}`);
        },
        deleteObject: async (params) => {
          deletedKeys.push(`${params.bucket}/${params.key}`);
        },
      };

      const s3Adapter = createFileStoragePort(
        {
          STORAGE_DRIVER: 's3',
          STORAGE_ENDPOINT: 'https://vodafonecloud.example',
          STORAGE_REGION: 'eu-west-2',
          STORAGE_BUCKET: 'foodapp-prod',
          STORAGE_ACCESS_KEY_ID: 'key-1',
          STORAGE_SECRET_ACCESS_KEY: 'secret-1',
          STORAGE_PUBLIC_BASE_URL: 'https://foodapp.co.uk',
        },
        fakeS3Transport,
      );

      expect(s3Adapter).toBeInstanceOf(S3CompatibleStorageAdapter);
      expect(s3Adapter.driver).toBe('s3');

      const s3Saved = await s3Adapter.uploadStaffFile(validFile);
      expect(s3Saved.ok).toBe(true);
      if (s3Saved.ok) {
        expect(s3Saved.value.url.startsWith('https://foodapp.co.uk')).toBe(true);
        await s3Adapter.deleteStaffFile(s3Saved.value.url);
      }

      expect(uploadedKeys).toHaveLength(1);
      expect(deletedKeys).toHaveLength(1);
      expect(readStorageEnvironmentOptions({}).driver).toBe('local');

      const s3Bad = await s3Adapter.uploadStaffFile(badFile);
      expect(s3Bad.ok).toBe(false);

      const cashierReq = buildPosStaffContext({
        actorId: 'cashier-self-1',
        permissions: [
          'orders:order:read',
        ],
      });
      const cashierProfileHandler = new UpdatePosStaffProfileCommandHandler(
        {
          rehydrate: async () => null,
        },
        {
          commit: async () => {},
        },
        {
          loadStaffMemberBaseline: async () => undefined,
        } as never,
        s3Adapter,
        new AuthorizationPolicy(cashierReq),
        cashierReq,
      );
      const missingStaffRes = await cashierProfileHandler.execute({
        staffId: SEED_IDS.NON_EXISTENT,
        fullName: 'Nobody',
      });
      expect(missingStaffRes.ok).toBe(false);

      const otherStaff = StaffMemberAggregate.empty('other-staff-2');
      otherStaff.restoreFromMemento({
        aggregateId: 'other-staff-2',
        aggregateType: 'StaffMemberAggregate',
        version: 1,
        createdAt: new Date(),
        state: {
          id: 'other-staff-2',
          brandId: SEED_IDS.PIZZA_HUT_BRAND,
          fullName: 'Other Staff',
          preferredName: null,
          username: 'other',
          email: null,
          primaryPhone: null,
          secondaryPhone: null,
          whatsappNumber: null,
          staffCode: '199',
          pinHash: null,
          primaryRoleId: 'role-1',
          primaryAddress: null,
          secondaryAddress: null,
          avatarUrl: null,
          idProofs: normalizeStaffIdProofs(null),
          designation: null,
          isSuspended: false,
          isOffboarded: false,
        },
      });
      const forbiddenOtherHandler = new UpdatePosStaffProfileCommandHandler(
        {
          rehydrate: async () => otherStaff as never,
        },
        {
          commit: async () => {},
        },
        {
          loadStaffMemberBaseline: async () => undefined,
        } as never,
        s3Adapter,
        new AuthorizationPolicy(cashierReq),
        cashierReq,
      );
      const forbiddenOtherRes = await forbiddenOtherHandler.execute({
        staffId: 'other-staff-2',
        fullName: 'Hijack Name',
      });
      expect(forbiddenOtherRes.ok).toBe(false);
    } finally {
      await fs.rm(tmpDir, {
        recursive: true,
        force: true,
      });
    }
  });
});
