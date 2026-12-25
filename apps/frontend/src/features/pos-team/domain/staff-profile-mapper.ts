import type { CreatePosStaffBody, StaffIdProofItem, UpdatePosStaffProfileBody } from '@/api/types';

export interface StaffIdProofSlotDraft {
  readonly id: string;
  readonly name: string;
  readonly value: string;
}

export const MAX_STAFF_ID_PROOFS = 5;

export const REGIONAL_ID_PROOF_PRESETS: readonly string[] = [
  'Work Permit',
  'UK NI Number',
  'Passport',
  'Driving Licence',
  'Proof of Address',
  'BRP / Share Code',
  'CNIC',
];

function trimOrNull(raw: string): string | null {
  const clean = raw.trim();
  return clean.length > 0 ? clean : null;
}

// Hydrates an immutable 5-slot draft array from BrandStaffItem['idProofs']
export function buildInitialIdProofSlots(
  proofs?: readonly StaffIdProofItem[],
): readonly StaffIdProofSlotDraft[] {
  const slots: StaffIdProofSlotDraft[] = [];
  for (let i = 0; i < MAX_STAFF_ID_PROOFS; i += 1) {
    const item = proofs?.[i];
    slots.push({
      id: `proof-slot-${i + 1}`,
      name: item?.name ?? '',
      value: item?.value ?? '',
    });
  }
  return slots;
}

// Maps the 5-slot array into CreatePosStaffBody's optional idProofName1..5 / idProofValue1..5 fields
export function mapIdProofSlotsToCreateFields(
  slots: readonly StaffIdProofSlotDraft[],
): Pick<
  CreatePosStaffBody,
  | 'idProofName1'
  | 'idProofValue1'
  | 'idProofName2'
  | 'idProofValue2'
  | 'idProofName3'
  | 'idProofValue3'
  | 'idProofName4'
  | 'idProofValue4'
  | 'idProofName5'
  | 'idProofValue5'
> {
  const s = buildInitialIdProofSlots(
    slots.map((item) => ({
      name: trimOrNull(item.name),
      value: trimOrNull(item.value),
    })),
  );
  return {
    idProofName1: trimOrNull(s[0]?.name ?? ''),
    idProofValue1: trimOrNull(s[0]?.value ?? ''),
    idProofName2: trimOrNull(s[1]?.name ?? ''),
    idProofValue2: trimOrNull(s[1]?.value ?? ''),
    idProofName3: trimOrNull(s[2]?.name ?? ''),
    idProofValue3: trimOrNull(s[2]?.value ?? ''),
    idProofName4: trimOrNull(s[3]?.name ?? ''),
    idProofValue4: trimOrNull(s[3]?.value ?? ''),
    idProofName5: trimOrNull(s[4]?.name ?? ''),
    idProofValue5: trimOrNull(s[4]?.value ?? ''),
  };
}

// Diffs current 5-slot array against initial slots and emits ONLY changed slots for PATCH
export function mapDirtyIdProofSlotsToPatchFields(
  initialSlots: readonly StaffIdProofSlotDraft[],
  currentSlots: readonly StaffIdProofSlotDraft[],
): {
  readonly hasChanges: boolean;
  readonly fields: Pick<
    UpdatePosStaffProfileBody,
    | 'idProofName1'
    | 'idProofValue1'
    | 'idProofName2'
    | 'idProofValue2'
    | 'idProofName3'
    | 'idProofValue3'
    | 'idProofName4'
    | 'idProofValue4'
    | 'idProofName5'
    | 'idProofValue5'
  >;
} {
  const nameKeys = [
    'idProofName1',
    'idProofName2',
    'idProofName3',
    'idProofName4',
    'idProofName5',
  ] as const;
  const valueKeys = [
    'idProofValue1',
    'idProofValue2',
    'idProofValue3',
    'idProofValue4',
    'idProofValue5',
  ] as const;

  const patch: Record<string, string | null> = {};
  let hasChanges = false;

  for (let i = 0; i < MAX_STAFF_ID_PROOFS; i += 1) {
    const prevName = trimOrNull(initialSlots[i]?.name ?? '');
    const prevValue = trimOrNull(initialSlots[i]?.value ?? '');
    const nextName = trimOrNull(currentSlots[i]?.name ?? '');
    const nextValue = trimOrNull(currentSlots[i]?.value ?? '');

    const nameKey = nameKeys[i];
    const valueKey = valueKeys[i];
    if (nameKey && prevName !== nextName) {
      patch[nameKey] = nextName;
      hasChanges = true;
    }
    if (valueKey && prevValue !== nextValue) {
      patch[valueKey] = nextValue;
      hasChanges = true;
    }
  }

  return {
    hasChanges,
    fields: patch,
  };
}
