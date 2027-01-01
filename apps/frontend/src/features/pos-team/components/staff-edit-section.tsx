import { RotateCcw, Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type {
  BrandPermission,
  BrandPermissionCatalogEntry,
  BrandStaffItem,
  DirectPermissionRule,
  PermissionRiskPolicy,
  StaffRoleItem,
  UpdatePosStaffProfileBody,
} from '@/api/types';
import { Button } from '@/components/ui/button';
import {
  useAssignStaffBranchAccessMutation,
  useUpdatePosStaffProfileMutation,
} from '@/features/pos-team/api/pos-team-api';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import {
  type StaffAddressesDraft,
  StaffAddressesSection,
} from '@/features/pos-team/components/staff-addresses-section';
import { StaffBranchAccessCard } from '@/features/pos-team/components/staff-branch-access-card';
import {
  type StaffContactsDraft,
  StaffContactsSection,
} from '@/features/pos-team/components/staff-contacts-section';
import { StaffIdProofsSection } from '@/features/pos-team/components/staff-id-proofs-section';
import {
  type StaffPersonalInfoDraft,
  StaffPersonalInfoSection,
} from '@/features/pos-team/components/staff-personal-info-section';
import { StaffPinResetCard } from '@/features/pos-team/components/staff-pin-reset-card';
import { StaffSuspendCard } from '@/features/pos-team/components/staff-suspend-card';
import {
  computeEffectivePermissions,
  type DirectOverrideState,
  evaluateCapabilityDiff,
} from '@/features/pos-team/domain/permission-policy';
import {
  buildInitialIdProofSlots,
  mapDirtyIdProofSlotsToPatchFields,
  type StaffIdProofSlotDraft,
} from '@/features/pos-team/domain/staff-profile-mapper';

function hasValidIdProofSlots(slots: readonly StaffIdProofSlotDraft[]): boolean {
  return slots.every((s) => {
    const hasName = s.name.trim().length > 0;
    const hasValue = s.value.trim().length > 0;
    return hasName === hasValue;
  });
}

interface FullProfileSnapshot {
  readonly personal: StaffPersonalInfoDraft;
  readonly contacts: StaffContactsDraft;
  readonly addresses: StaffAddressesDraft;
  readonly idProofSlots: readonly StaffIdProofSlotDraft[];
}

interface ProfileChangeItem {
  readonly id: string;
  readonly label: string;
  readonly onRevert: () => void;
}

function createProfileSnapshot(staff?: BrandStaffItem): FullProfileSnapshot {
  return {
    personal: {
      fullName: staff?.profile.fullName ?? '',
      preferredName: staff?.profile.preferredName ?? '',
      designation: staff?.profile.designation ?? '',
      email: staff?.profile.email ?? '',
      avatarUrl: staff?.profile.avatarUrl ?? '',
    },
    contacts: {
      primaryPhone: staff?.profile.primaryPhone ?? '',
      secondaryPhone: staff?.profile.secondaryPhone ?? '',
      whatsappNumber: staff?.profile.whatsappNumber ?? '',
    },
    addresses: {
      primaryAddress: staff?.profile.primaryAddress ?? '',
      secondaryAddress: staff?.profile.secondaryAddress ?? '',
    },
    idProofSlots: buildInitialIdProofSlots(staff?.idProofs),
  };
}

function buildDirtyProfilePatch(
  base: FullProfileSnapshot,
  cur: FullProfileSnapshot,
): {
  readonly hasChanges: boolean;
  readonly body: UpdatePosStaffProfileBody;
} {
  const proofDiff = mapDirtyIdProofSlotsToPatchFields(base.idProofSlots, cur.idProofSlots);
  const body: Record<string, string | null> = {
    ...proofDiff.fields,
  };
  let hasChanges = proofDiff.hasChanges;

  const flatPairs: readonly (readonly [
    keyof UpdatePosStaffProfileBody,
    string,
    string,
  ])[] = [
    [
      'fullName',
      base.personal.fullName,
      cur.personal.fullName,
    ],
    [
      'preferredName',
      base.personal.preferredName,
      cur.personal.preferredName,
    ],
    [
      'designation',
      base.personal.designation,
      cur.personal.designation,
    ],
    [
      'email',
      base.personal.email,
      cur.personal.email,
    ],
    [
      'avatarUrl',
      base.personal.avatarUrl,
      cur.personal.avatarUrl,
    ],
    [
      'primaryPhone',
      base.contacts.primaryPhone,
      cur.contacts.primaryPhone,
    ],
    [
      'secondaryPhone',
      base.contacts.secondaryPhone,
      cur.contacts.secondaryPhone,
    ],
    [
      'whatsappNumber',
      base.contacts.whatsappNumber,
      cur.contacts.whatsappNumber,
    ],
    [
      'primaryAddress',
      base.addresses.primaryAddress,
      cur.addresses.primaryAddress,
    ],
    [
      'secondaryAddress',
      base.addresses.secondaryAddress,
      cur.addresses.secondaryAddress,
    ],
  ];

  for (const [key, prevRaw, nextRaw] of flatPairs) {
    if (prevRaw.trim() !== nextRaw.trim()) {
      body[key] = key === 'fullName' ? nextRaw.trim() : nextRaw.trim() || null;
      hasChanges = true;
    }
  }

  return {
    hasChanges,
    body,
  };
}

function collectObjectFieldChanges<T extends object>(params: {
  readonly saved: T;
  readonly current: T;
  readonly fields: readonly {
    readonly key: keyof T;
    readonly label: string;
  }[];
  readonly onResetField: (key: keyof T) => void;
}): ProfileChangeItem[] {
  const items: ProfileChangeItem[] = [];
  for (const field of params.fields) {
    const prevVal = String(params.saved[field.key] ?? '').trim();
    const curVal = String(params.current[field.key] ?? '').trim();
    if (prevVal !== curVal) {
      items.push({
        id: String(field.key),
        label: field.label,
        onRevert: () => params.onResetField(field.key),
      });
    }
  }
  return items;
}

function collectIdProofChanges(params: {
  readonly savedSlots: readonly StaffIdProofSlotDraft[];
  readonly currentSlots: readonly StaffIdProofSlotDraft[];
  readonly onResetSlot: (slotIdx: number, prevSlot?: StaffIdProofSlotDraft) => void;
}): ProfileChangeItem[] {
  const items: ProfileChangeItem[] = [];
  for (let i = 0; i < params.savedSlots.length; i += 1) {
    const prevSlot = params.savedSlots[i];
    const curSlot = params.currentSlots[i];
    const nameChanged = (prevSlot?.name ?? '').trim() !== (curSlot?.name ?? '').trim();
    const valueChanged = (prevSlot?.value ?? '').trim() !== (curSlot?.value ?? '').trim();
    if (nameChanged || valueChanged) {
      const slotIdx = i;
      const proofName = (curSlot?.name || prevSlot?.name || `ID Proof #${slotIdx + 1}`).trim();
      items.push({
        id: `proof-${slotIdx}`,
        label: `ID: ${proofName}`,
        onRevert: () => params.onResetSlot(slotIdx, prevSlot),
      });
    }
  }
  return items;
}

function buildProfileChangeItems(params: {
  readonly savedSnap: FullProfileSnapshot;
  readonly currentSnap: FullProfileSnapshot;
  readonly setPersonal: (updater: (prev: StaffPersonalInfoDraft) => StaffPersonalInfoDraft) => void;
  readonly setContacts: (updater: (prev: StaffContactsDraft) => StaffContactsDraft) => void;
  readonly setAddresses: (updater: (prev: StaffAddressesDraft) => StaffAddressesDraft) => void;
  readonly setIdProofSlots: (
    updater: (prev: readonly StaffIdProofSlotDraft[]) => readonly StaffIdProofSlotDraft[],
  ) => void;
}): ProfileChangeItem[] {
  const { savedSnap, currentSnap } = params;
  return [
    ...collectObjectFieldChanges({
      saved: savedSnap.personal,
      current: currentSnap.personal,
      fields: [
        {
          key: 'fullName',
          label: 'Full Name',
        },
        {
          key: 'preferredName',
          label: 'Preferred Name',
        },
        {
          key: 'designation',
          label: 'Designation',
        },
        {
          key: 'email',
          label: 'Work Email',
        },
        {
          key: 'avatarUrl',
          label: 'Profile Photo',
        },
      ],
      onResetField: (key) =>
        params.setPersonal((p) => ({
          ...p,
          [key]: savedSnap.personal[key],
        })),
    }),
    ...collectObjectFieldChanges({
      saved: savedSnap.contacts,
      current: currentSnap.contacts,
      fields: [
        {
          key: 'primaryPhone',
          label: 'Primary Phone',
        },
        {
          key: 'secondaryPhone',
          label: 'Secondary Phone',
        },
        {
          key: 'whatsappNumber',
          label: 'WhatsApp Number',
        },
      ],
      onResetField: (key) =>
        params.setContacts((c) => ({
          ...c,
          [key]: savedSnap.contacts[key],
        })),
    }),
    ...collectObjectFieldChanges({
      saved: savedSnap.addresses,
      current: currentSnap.addresses,
      fields: [
        {
          key: 'primaryAddress',
          label: 'Primary Address',
        },
        {
          key: 'secondaryAddress',
          label: 'Secondary Address',
        },
      ],
      onResetField: (key) =>
        params.setAddresses((a) => ({
          ...a,
          [key]: savedSnap.addresses[key],
        })),
    }),
    ...collectIdProofChanges({
      savedSlots: savedSnap.idProofSlots,
      currentSlots: currentSnap.idProofSlots,
      onResetSlot: (slotIdx, prevSlot) =>
        params.setIdProofSlots((slots) =>
          slots.map((s, idx) =>
            idx === slotIdx
              ? {
                  id: s.id,
                  name: prevSlot?.name ?? '',
                  value: prevSlot?.value ?? '',
                }
              : s,
          ),
        ),
    }),
  ];
}

function PendingProfileUpdatesBar(props: {
  readonly items: readonly ProfileChangeItem[];
  readonly canSave: boolean;
  readonly isPending: boolean;
  readonly onCancelAll: () => void;
  readonly onSave: () => void;
}) {
  return (
    <div className='space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3.5'>
      <div className='flex flex-wrap items-center gap-1.5'>
        <span className='mr-1 font-semibold text-xs'>Pending Profile Updates:</span>
        {props.items.map((item) => (
          <span
            key={item.id}
            className='inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 font-medium text-xs'>
            <span>{item.label}</span>
            <button
              type='button'
              aria-label={`Undo ${item.label} change`}
              onClick={item.onRevert}
              className='rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'>
              <X className='size-3' />
            </button>
          </span>
        ))}
      </div>

      <div className='flex items-center justify-end gap-2'>
        <Button size='sm' variant='ghost' isDisabled={props.isPending} onPress={props.onCancelAll}>
          <RotateCcw className='size-3.5' />
          <span>Cancel</span>
        </Button>
        <Button size='sm' isDisabled={!props.canSave || props.isPending} onPress={props.onSave}>
          <Save className='size-3.5' />
          <span>{props.isPending ? 'Saving Profile...' : 'Save Profile & ID Proofs'}</span>
        </Button>
      </div>
    </div>
  );
}

function buildOverrideMap(
  rules: readonly {
    readonly permission: BrandPermission;
    readonly effect: 'ALLOW' | 'DENY';
  }[],
): Map<BrandPermission, DirectOverrideState> {
  const map = new Map<BrandPermission, DirectOverrideState>();
  for (const r of rules) map.set(r.permission, r.effect);
  return map;
}

export function renderEditStaffSection(props: {
  readonly staffId: string;
  readonly currentActorId?: string;
  readonly actorHasBrandOwnership?: boolean;
  readonly onAvatarChange?: (nextAvatarUrl: string) => void;
  readonly existingStaff?: BrandStaffItem;
  readonly initialRoleId: string;
  readonly initialStaffCode: string;
  readonly initialDirectRules: readonly {
    readonly permission: BrandPermission;
    readonly effect: 'ALLOW' | 'DENY';
  }[];
  readonly branchId: string;
  readonly roles: readonly StaffRoleItem[];
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly riskPolicies: readonly PermissionRiskPolicy[];
  readonly actorBrandSet: ReadonlySet<BrandPermission>;
}) {
  return <EditStaffSection {...props} />;
}

function areOverrideMapsEqual(
  a: ReadonlyMap<BrandPermission, DirectOverrideState>,
  b: ReadonlyMap<BrandPermission, DirectOverrideState>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a.entries()) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

function filterAssignablePerms(permissions?: readonly string[]): BrandPermission[] {
  return (permissions ?? []).filter((perm): perm is BrandPermission => perm !== 'brand:ownership:hold');
}

function buildDirectRulesList(
  overrides: ReadonlyMap<BrandPermission, DirectOverrideState>,
): DirectPermissionRule[] {
  const directRules: DirectPermissionRule[] = [];
  for (const [permission, effect] of overrides.entries()) {
    if (effect === 'ALLOW' || effect === 'DENY') {
      directRules.push({
        permission,
        effect,
      });
    }
  }
  return directRules;
}

function EditStaffSection(props: {
  readonly staffId: string;
  readonly currentActorId?: string;
  readonly actorHasBrandOwnership?: boolean;
  readonly onAvatarChange?: (nextAvatarUrl: string) => void;
  readonly existingStaff?: BrandStaffItem;
  readonly initialRoleId: string;
  readonly initialStaffCode: string;
  readonly initialDirectRules: readonly {
    readonly permission: BrandPermission;
    readonly effect: 'ALLOW' | 'DENY';
  }[];
  readonly branchId: string;
  readonly roles: readonly StaffRoleItem[];
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly riskPolicies: readonly PermissionRiskPolicy[];
  readonly actorBrandSet: ReadonlySet<BrandPermission>;
}) {
  const [savedSnap, setSavedSnap] = useState<FullProfileSnapshot>(() =>
    createProfileSnapshot(props.existingStaff),
  );
  const [personal, setPersonal] = useState<StaffPersonalInfoDraft>(savedSnap.personal);
  const [contacts, setContacts] = useState<StaffContactsDraft>(savedSnap.contacts);
  const [addresses, setAddresses] = useState<StaffAddressesDraft>(savedSnap.addresses);
  const [idProofSlots, setIdProofSlots] = useState<readonly StaffIdProofSlotDraft[]>(
    savedSnap.idProofSlots,
  );
  const [hydrated, setHydrated] = useState(Boolean(props.existingStaff));

  const [roleId, setRoleId] = useState(props.initialRoleId);
  const [savedRoleId, setSavedRoleId] = useState(props.initialRoleId);
  const [overrides, setOverrides] = useState<Map<BrandPermission, DirectOverrideState>>(() =>
    buildOverrideMap(props.initialDirectRules),
  );
  const [savedOverrides, setSavedOverrides] = useState<Map<BrandPermission, DirectOverrideState>>(
    () => buildOverrideMap(props.initialDirectRules),
  );
  const [consentAcknowledged, setConsentAcknowledged] = useState(false);
  const [auditReason, setAuditReason] = useState('');
  const [isEditingProof, setIsEditingProof] = useState(false);

  useEffect(() => {
    if (props.existingStaff && !hydrated) {
      const next = createProfileSnapshot(props.existingStaff);
      setSavedSnap(next);
      setPersonal(next.personal);
      setContacts(next.contacts);
      setAddresses(next.addresses);
      setIdProofSlots(next.idProofSlots);
      setHydrated(true);
    }
  }, [
    props.existingStaff,
    hydrated,
  ]);

  // Sync roleId when server state updates (e.g. after Co-Owner elevation) unless user has unsaved role edits
  useEffect(() => {
    if (props.initialRoleId && roleId === savedRoleId && props.initialRoleId !== savedRoleId) {
      setRoleId(props.initialRoleId);
      setSavedRoleId(props.initialRoleId);
    }
  }, [
    props.initialRoleId,
    roleId,
    savedRoleId,
  ]);

  const isSelf = Boolean(props.currentActorId && props.currentActorId === props.staffId);
  const isAccessLocked = isSelf || Boolean(props.existingStaff?.isOwner);
  const openAccessOnLoad =
    typeof window !== 'undefined' && window.location.hash === '#branch-access';

  const updateProfileMutation = useUpdatePosStaffProfileMutation(props.staffId);
  const assignMutation = useAssignStaffBranchAccessMutation(props.staffId);

  const currentSnap: FullProfileSnapshot = {
    personal,
    contacts,
    addresses,
    idProofSlots,
  };
  const profilePatch = buildDirtyProfilePatch(savedSnap, currentSnap);
  const areProofsValid = !isEditingProof && hasValidIdProofSlots(idProofSlots);
  const profileChangeItems = buildProfileChangeItems({
    savedSnap,
    currentSnap,
    setPersonal,
    setContacts,
    setAddresses,
    setIdProofSlots,
  });

  const handleCancelAllProfile = () => {
    setPersonal(savedSnap.personal);
    setContacts(savedSnap.contacts);
    setAddresses(savedSnap.addresses);
    setIdProofSlots(savedSnap.idProofSlots);
    props.onAvatarChange?.(savedSnap.personal.avatarUrl);
  };

  const handleSaveProfile = () => {
    if (!profilePatch.hasChanges || personal.fullName.trim().length < 2 || !areProofsValid) return;
    updateProfileMutation.mutate(profilePatch.body, {
      onSuccess: () => {
        setSavedSnap(currentSnap);
        toast.success('Staff profile & ID proofs saved.');
      },
    });
  };
  const hasAccessChanges =
    roleId !== savedRoleId || !areOverrideMapsEqual(overrides, savedOverrides);

  const selectedRole = props.roles.find((r) => r.id === roleId);
  const committedRole = props.roles.find((r) => r.id === savedRoleId);
  const roleChanged = roleId !== savedRoleId;
  const baseDiff = evaluateCapabilityDiff({
    baselinePermissions: computeEffectivePermissions({
      rolePermissions: filterAssignablePerms(committedRole?.permissions),
      overrides: savedOverrides,
    }),
    nextPermissions: computeEffectivePermissions({
      rolePermissions: filterAssignablePerms(selectedRole?.permissions),
      overrides,
    }),
    catalog: props.catalog,
    riskPolicies: props.riskPolicies,
  });
  const diff = {
    ...baseDiff,
    requiresAuditReason: baseDiff.requiresAuditReason || roleChanged,
  };
  const canSaveAccess =
    (!diff.requiresConsent || consentAcknowledged) &&
    (!diff.requiresAuditReason || auditReason.trim().length >= 3);

  const handleSaveAccess = () => {
    if (isAccessLocked || !roleId || !canSaveAccess) return;
    assignMutation.mutate(
      {
        branchId: props.branchId,
        roleId,
        directRules: buildDirectRulesList(overrides),
        consentAcknowledged: diff.requiresConsent ? consentAcknowledged : undefined,
        auditReason: diff.requiresAuditReason ? auditReason.trim() : undefined,
      },
      {
        onSuccess: () => {
          setSavedRoleId(roleId);
          setSavedOverrides(new Map(overrides));
          setConsentAcknowledged(false);
          setAuditReason('');
          toast.dismiss('staff-access-dirty');
          toast.success('Branch role and permission overrides saved.');
        },
      },
    );
  };

  const errorMessage = updateProfileMutation.error?.message ?? assignMutation.error?.message;

  return (
    <div className='space-y-4'>
      {errorMessage && <p className='text-destructive text-xs'>{errorMessage}</p>}

      <CollapsiblePanelCard
        title='Staff Profile & Regional IDs'
        summary={
          personal.preferredName ||
          personal.fullName ||
          'Personal info, phones, addresses & ID proofs'
        }
        defaultOpen>
        <StaffPersonalInfoSection
          value={personal}
          onChange={setPersonal}
          onAvatarChange={props.onAvatarChange}
        />
        <StaffContactsSection value={contacts} onChange={setContacts} />
        <StaffAddressesSection value={addresses} onChange={setAddresses} />
        <StaffIdProofsSection
          slots={idProofSlots}
          onChange={setIdProofSlots}
          onEditingChange={setIsEditingProof}
        />

        {profilePatch.hasChanges && (
          <PendingProfileUpdatesBar
            items={profileChangeItems}
            canSave={personal.fullName.trim().length >= 2 && areProofsValid}
            isPending={updateProfileMutation.isPending}
            onCancelAll={handleCancelAllProfile}
            onSave={handleSaveProfile}
          />
        )}
      </CollapsiblePanelCard>

      <StaffPinResetCard
        staffId={props.staffId}
        username={props.existingStaff?.username}
        email={props.existingStaff?.profile.email}
        hasPinConfigured={props.existingStaff?.hasPinConfigured}
        initialStaffCode={props.initialStaffCode}
        onSaved={(msg) => toast.success(msg)}
      />

      <StaffBranchAccessCard
        isAccessLocked={isAccessLocked}
        isSelf={isSelf}
        actorHasBrandOwnership={Boolean(props.actorHasBrandOwnership)}
        initialOpen={openAccessOnLoad}
        roles={props.roles}
        roleId={roleId}
        onSelectRole={(id) => {
          if (id === roleId) return;
          setRoleId(id);
          setConsentAcknowledged(false);
          toast.info('Unsaved role change — click Save Role & Permission Overrides to apply.', {
            id: 'staff-access-dirty',
          });
        }}
        catalog={props.catalog}
        actorBrandSet={props.actorBrandSet}
        overrides={overrides}
        onChangeOverride={(perm, next) => {
          const nextMap = new Map(overrides);
          if (next === 'INHERIT') nextMap.delete(perm);
          else nextMap.set(perm, next);
          setOverrides(nextMap);
          setConsentAcknowledged(false);
          toast.info('Unsaved permission override — click Save to commit.', {
            id: 'staff-access-dirty',
          });
        }}
        diff={diff}
        consentAcknowledged={consentAcknowledged}
        onConsentChange={setConsentAcknowledged}
        auditReason={auditReason}
        onAuditReasonChange={setAuditReason}
        savedRoleId={savedRoleId}
        savedOverrides={savedOverrides}
        onRevertRole={() => {
          setRoleId(savedRoleId);
          setConsentAcknowledged(false);
        }}
        onRevertOverride={(perm) => {
          const nextMap = new Map(overrides);
          const original = savedOverrides.get(perm);
          if (original) nextMap.set(perm, original);
          else nextMap.delete(perm);
          setOverrides(nextMap);
          setConsentAcknowledged(false);
        }}
        onCancelAll={() => {
          setRoleId(savedRoleId);
          setOverrides(new Map(savedOverrides));
          setConsentAcknowledged(false);
          setAuditReason('');
          toast.dismiss('staff-access-dirty');
        }}
        hasChanges={hasAccessChanges}
        canSave={canSaveAccess}
        isPending={assignMutation.isPending}
        onSave={handleSaveAccess}
      />

      <StaffSuspendCard
        staffId={props.staffId}
        targetStaffName={
          props.existingStaff?.profile.preferredName ||
          props.existingStaff?.profile.fullName ||
          'this staff member'
        }
        isTargetOwner={Boolean(props.existingStaff?.isOwner)}
        isTargetBrandAdmin={Boolean(props.existingStaff?.isBrandAdmin)}
        isSuspended={Boolean(props.existingStaff?.isSuspended)}
        suspendedAt={props.existingStaff?.suspendedAt}
        suspensionReason={props.existingStaff?.suspensionReason}
        actorHasBrandOwnership={Boolean(props.actorHasBrandOwnership)}
        isSelf={isSelf}
      />
    </div>
  );
}
