import { useNavigate } from '@tanstack/react-router';
import { AlertCircle, Check, Eye, Pencil, UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { BrandPermissionCatalogEntry, StaffRoleItem } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { SixDigitOtpInput } from '@/components/ui/six-digit-otp-input';
import {
  useAssignablePermissionsQuery,
  useBrandStaffQuery,
  useCreatePosStaffMutation,
} from '@/features/pos-team/api/pos-team-api';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import {
  type StaffAddressesDraft,
  StaffAddressesSection,
} from '@/features/pos-team/components/staff-addresses-section';
import {
  type StaffContactsDraft,
  StaffContactsSection,
} from '@/features/pos-team/components/staff-contacts-section';
import { StaffIdProofsSection } from '@/features/pos-team/components/staff-id-proofs-section';
import {
  type StaffPersonalInfoDraft,
  StaffPersonalInfoSection,
} from '@/features/pos-team/components/staff-personal-info-section';
import {
  isBrandAdminRole,
  isProtectedOwnerRole,
  resolveRoleSeverityPresentation,
  sortRolesByAuthority,
} from '@/features/pos-team/domain/permission-policy';
import {
  buildInitialIdProofSlots,
  mapIdProofSlotsToCreateFields,
  type StaffIdProofSlotDraft,
} from '@/features/pos-team/domain/staff-profile-mapper';
import { APP_ROUTES } from '@/lib/app-routes';
import {
  isValidStaffPin,
  STAFF_CODE_MAX_LENGTH,
  STAFF_CODE_MIN_LENGTH,
  STAFF_PIN_LENGTH,
  sanitizeDigits,
} from '@/lib/numeric-input';

// Computes the next unused numeric staff code (starting from 101) from existing brand staff
function computeNextAvailableStaffCode(
  staffList: readonly {
    readonly staffCode: string | null;
  }[],
): string {
  let maxNumeric = 100;
  const used = new Set<string>();
  for (const member of staffList) {
    const code = member.staffCode?.trim();
    if (!code) continue;
    used.add(code);
    const parsed = Number.parseInt(code, 10);
    if (!Number.isNaN(parsed) && parsed > maxNumeric) {
      maxNumeric = parsed;
    }
  }
  let candidate = String(maxNumeric + 1);
  while (used.has(candidate)) {
    candidate = String(Number.parseInt(candidate, 10) + 1);
  }
  return candidate;
}

function buildCreateStaffBody(params: {
  readonly personal: StaffPersonalInfoDraft;
  readonly contacts: StaffContactsDraft;
  readonly addresses: StaffAddressesDraft;
  readonly idProofSlots: readonly StaffIdProofSlotDraft[];
  readonly username: string;
  readonly password: string;
  readonly staffCode: string;
  readonly pin: string;
  readonly branchId: string;
  readonly roleId: string;
}) {
  return {
    ...mapIdProofSlotsToCreateFields(params.idProofSlots),
    fullName: params.personal.fullName.trim(),
    preferredName: params.personal.preferredName.trim() || null,
    designation: params.personal.designation.trim() || null,
    username: params.username.trim().toLowerCase(),
    email: params.personal.email.trim() || null,
    primaryPhone: params.contacts.primaryPhone.trim() || null,
    secondaryPhone: params.contacts.secondaryPhone.trim() || null,
    whatsappNumber: params.contacts.whatsappNumber.trim() || null,
    primaryAddress: params.addresses.primaryAddress.trim() || null,
    secondaryAddress: params.addresses.secondaryAddress.trim() || null,
    avatarUrl: params.personal.avatarUrl.trim() || null,
    password: params.password,
    staffCode: params.staffCode.trim() || undefined,
    pin: params.pin.trim() || undefined,
    branchId: params.branchId,
    roleId: params.roleId,
  };
}

function validateStaffCreationInputs(params: {
  readonly cleanStaffCode: string;
  readonly conflictingStaffName?: string;
  readonly hasAnyPinInput: boolean;
  readonly pin: string;
  readonly confirmPin: string;
}): string | null {
  if (params.conflictingStaffName) {
    return `Staff code "${params.cleanStaffCode}" is already assigned to ${params.conflictingStaffName}.`;
  }
  if (params.cleanStaffCode.length > 0 && params.cleanStaffCode.length < STAFF_CODE_MIN_LENGTH) {
    return `Staff code must be at least ${STAFF_CODE_MIN_LENGTH} digits.`;
  }
  if (!params.hasAnyPinInput) return null;
  if (params.cleanStaffCode.length < STAFF_CODE_MIN_LENGTH) {
    return 'A numeric Staff Code is required when setting an initial 6-digit PIN.';
  }
  if (!isValidStaffPin(params.pin) || !isValidStaffPin(params.confirmPin)) {
    return `PIN fields must be exactly ${STAFF_PIN_LENGTH} digits.`;
  }
  if (params.pin !== params.confirmPin) {
    return 'Initial PIN and Confirm PIN do not match.';
  }
  return null;
}

function StaffCodeAvailabilityHint(props: {
  readonly cleanStaffCode: string;
  readonly conflictingStaffName?: string;
}) {
  if (props.conflictingStaffName) {
    return (
      <p className='text-[11px] text-destructive'>
        Code #{props.cleanStaffCode} is already assigned to {props.conflictingStaffName}.
      </p>
    );
  }
  if (props.cleanStaffCode.length > 0 && props.cleanStaffCode.length < STAFF_CODE_MIN_LENGTH) {
    return (
      <p className='text-[11px] text-destructive'>Enter at least {STAFF_CODE_MIN_LENGTH} digits.</p>
    );
  }
  if (props.cleanStaffCode.length >= STAFF_CODE_MIN_LENGTH) {
    return (
      <p className='text-[11px] text-sky-700 dark:text-sky-300'>
        Code #{props.cleanStaffCode} is available
      </p>
    );
  }
  return null;
}

function resolveDefaultRoleId(roles: readonly StaffRoleItem[]): string {
  const byName = (target: string) => roles.find((r) => r.name.toUpperCase() === target)?.id;
  return byName('NONE') ?? byName('STAFF') ?? '';
}

function CreateCredentialsSection(props: {
  readonly username: string;
  readonly onUsernameChange: (val: string) => void;
  readonly password: string;
  readonly onPasswordChange: (val: string) => void;
  readonly staffCode: string;
  readonly isCodeEditable: boolean;
  readonly onToggleCodeEdit: (next: boolean) => void;
  readonly onStaffCodeChange: (val: string) => void;
  readonly cleanStaffCode: string;
  readonly conflictingStaffName?: string;
}) {
  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='space-y-1'>
        <h3 className='font-semibold text-foreground text-xs'>Shift Sign-In &amp; Keypad Badge</h3>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Configure unique login credentials and numeric till badge ID for POS register access.
        </p>
      </div>

      <div className='max-w-xl space-y-4'>
        <div className='space-y-1.5'>
          <label htmlFor='new-staff-username' className='block font-medium text-xs'>
            Login Username
          </label>
          <Input
            id='new-staff-username'
            value={props.username}
            onChange={(e) => props.onUsernameChange(e.target.value)}
            placeholder='e.g. oliver.bennett'
          />
          <p className='text-[11px] text-muted-foreground'>
            Unique brand-scoped handle used to sign into POS terminals; permanently reserved for
            audit history.
          </p>
        </div>

        <div className='space-y-1.5'>
          <label htmlFor='new-staff-password' className='block font-medium text-xs'>
            Initial Password
          </label>
          <Input
            id='new-staff-password'
            type='password'
            value={props.password}
            onChange={(e) => props.onPasswordChange(e.target.value)}
          />
          <p className='text-[11px] text-muted-foreground'>
            Temporary password (minimum 6 characters) for starting a full shift session from any
            paired device.
          </p>
        </div>

        <div className='space-y-1.5'>
          <label htmlFor='new-staff-code' className='block font-medium text-xs'>
            Keypad Staff Code (Auto-Assigned)
          </label>
          <InputGroup className='max-w-xs'>
            <InputGroupInput
              id='new-staff-code'
              inputMode='numeric'
              readOnly={!props.isCodeEditable}
              value={props.staffCode}
              onChange={(e) => props.onStaffCodeChange(e.target.value)}
              placeholder='e.g. 104'
              className={`font-mono ${!props.isCodeEditable ? 'cursor-default text-muted-foreground' : ''}`}
            />
            <InputGroupAddon align='inline-end'>
              {props.isCodeEditable ? (
                <InputGroupButton
                  aria-label='Cancel custom staff code'
                  onPress={() => props.onToggleCodeEdit(false)}>
                  <X className='size-3.5' />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  aria-label='Edit staff code'
                  onPress={() => props.onToggleCodeEdit(true)}>
                  <Pencil className='size-3.5' />
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
          <StaffCodeAvailabilityHint
            cleanStaffCode={props.cleanStaffCode}
            conflictingStaffName={props.conflictingStaffName}
          />
          <p className='text-[11px] text-muted-foreground'>
            System-assigned numeric badge ID typed first on shared POS keypads — cannot be updated
            once assigned.
          </p>
        </div>
      </div>
    </section>
  );
}

function CreateRoleSection(props: {
  readonly operationalRoles: readonly StaffRoleItem[];
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly resolvedRoleId: string;
  readonly onSelectRole: (id: string) => void;
}) {
  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='space-y-1'>
        <h3 className='font-semibold text-foreground text-xs'>Branch Operational Role</h3>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Select the starting PBAC permission role for this branch. Brand Ownership is a single
          protected principal; Brand Admin requires Brand Owner approval.
        </p>
      </div>

      <div className='grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3'>
        {sortRolesByAuthority(props.operationalRoles, props.catalog).map((r) => {
          const isSelected = props.resolvedRoleId === r.id;
          const severity = resolveRoleSeverityPresentation(r, props.catalog);
          return (
            <button
              key={r.id}
              type='button'
              aria-pressed={isSelected}
              onClick={() => props.onSelectRole(r.id)}
              className={`flex flex-col items-start gap-2 rounded-2xl border bg-background p-3.5 text-left transition-colors ${
                isSelected
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                  : `${severity.unselectedBorderClass} hover:bg-muted/60`
              }`}>
              <div className='flex w-full items-center justify-between gap-2'>
                <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
                  <span className='truncate font-semibold text-xs'>{r.name}</span>
                  <Badge variant={severity.badgeVariant}>{severity.tierLabel}</Badge>
                  {!r.isSystemRole && (
                    <Badge
                      variant='outline'
                      className='border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'>
                      Custom
                    </Badge>
                  )}
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <Badge variant='outline' className='font-mono'>
                    {r.permissions.length} {r.permissions.length === 1 ? 'perm' : 'perms'}
                  </Badge>
                  {isSelected && <Check className='size-3.5 shrink-0 text-primary' />}
                </div>
              </div>
              <p className='line-clamp-2 text-[11px] text-muted-foreground leading-relaxed'>
                {r.description ||
                  'Custom brand role template with pre-selected branch permissions.'}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function CreatePinSection(props: {
  readonly showPin: boolean;
  readonly onShowPinChange: (show: boolean) => void;
  readonly pin: string;
  readonly onPinChange: (val: string) => void;
  readonly confirmPin: string;
  readonly onConfirmPinChange: (val: string) => void;
  readonly hasAnyPinInput: boolean;
}) {
  return (
    <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div className='space-y-1'>
          <h3 className='font-semibold text-foreground text-xs'>
            Initial 6-Digit Keypad PIN (Optional)
          </h3>
          <p className='text-[11px] text-muted-foreground leading-relaxed'>
            Personal 6-digit secret passcode entered after the Staff Code to unlock counter
            registers without typing a full password.
          </p>
        </div>
        <button
          type='button'
          aria-label='Hold to show PIN'
          onPointerDown={() => props.onShowPinChange(true)}
          onPointerUp={() => props.onShowPinChange(false)}
          onPointerLeave={() => props.onShowPinChange(false)}
          onPointerCancel={() => props.onShowPinChange(false)}
          onBlur={() => props.onShowPinChange(false)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-medium text-xs transition-colors select-none ${
            props.showPin
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-background text-foreground hover:bg-muted'
          }`}>
          <Eye className='size-3.5' />
          <span>{props.showPin ? 'Showing PIN' : 'Hold to Show PIN'}</span>
        </button>
      </div>

      <div className='max-w-xl space-y-4'>
        <div className='space-y-1.5'>
          <span className='block font-medium text-xs'>6-Digit Keypad PIN</span>
          <SixDigitOtpInput
            ariaLabel='Initial 6-Digit Keypad PIN'
            maxLength={STAFF_PIN_LENGTH}
            masked
            revealed={props.showPin}
            value={props.pin}
            onChange={props.onPinChange}
          />
          <p className='text-[11px] text-muted-foreground'>
            Stored as a salted cryptographic hash; can also be configured or reset later from the
            staff member profile.
          </p>
        </div>

        {props.hasAnyPinInput && (
          <div className='space-y-1.5'>
            <span className='block font-medium text-xs'>Confirm 6-Digit Keypad PIN</span>
            <SixDigitOtpInput
              ariaLabel='Confirm 6-Digit Keypad PIN'
              maxLength={STAFF_PIN_LENGTH}
              masked
              revealed={props.showPin}
              value={props.confirmPin}
              onChange={props.onConfirmPinChange}
            />
            <p className='text-[11px] text-muted-foreground'>
              Re-enter the exact same 6 digits to confirm there are no typos.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

export function renderCreateStaffCard(props: {
  readonly roles: readonly StaffRoleItem[];
  readonly branchId: string;
  readonly actorHasBrandOwnership: boolean;
}) {
  return (
    <CreateStaffCard
      roles={props.roles}
      branchId={props.branchId}
      actorHasBrandOwnership={props.actorHasBrandOwnership}
    />
  );
}

function CreateStaffCard(props: {
  readonly roles: readonly StaffRoleItem[];
  readonly branchId: string;
  readonly actorHasBrandOwnership: boolean;
}) {
  const navigate = useNavigate();
  const [personal, setPersonal] = useState<StaffPersonalInfoDraft>({
    fullName: '',
    preferredName: '',
    designation: '',
    email: '',
    avatarUrl: '',
  });
  const [contacts, setContacts] = useState<StaffContactsDraft>({
    primaryPhone: '',
    secondaryPhone: '',
    whatsappNumber: '',
  });
  const [addresses, setAddresses] = useState<StaffAddressesDraft>({
    primaryAddress: '',
    secondaryAddress: '',
  });
  const [idProofSlots, setIdProofSlots] = useState<readonly StaffIdProofSlotDraft[]>(() =>
    buildInitialIdProofSlots(),
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('ShiftPass123!');
  const [staffCode, setStaffCode] = useState('');
  const [staffCodeEditable, setStaffCodeEditable] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [roleId, setRoleId] = useState('');
  const staffQuery = useBrandStaffQuery(true);
  const permsQuery = useAssignablePermissionsQuery(true);
  const createMutation = useCreatePosStaffMutation();

  const existingStaffList = staffQuery.data ?? [];

  // Auto-populate the next available numeric staff code once brand staff list loads
  useEffect(() => {
    if (!staffCodeEditable && staffQuery.isSuccess) {
      setStaffCode(computeNextAvailableStaffCode(existingStaffList));
    }
  }, [
    staffCodeEditable,
    staffQuery.isSuccess,
    existingStaffList,
  ]);

  const cleanStaffCode = staffCode.trim();
  const conflictingStaff =
    cleanStaffCode.length > 0
      ? existingStaffList.find((m) => (m.staffCode ?? '').trim() === cleanStaffCode)
      : undefined;
  const isStaffCodeTooShort =
    cleanStaffCode.length > 0 && cleanStaffCode.length < STAFF_CODE_MIN_LENGTH;
  const isStaffCodeUnavailable = Boolean(conflictingStaff) || isStaffCodeTooShort;

  const operationalRoles = props.roles.filter(
    (r) =>
      !isProtectedOwnerRole(r.name) && (props.actorHasBrandOwnership || !isBrandAdminRole(r.name)),
  );
  const resolvedRoleId = roleId || resolveDefaultRoleId(operationalRoles);
  const hasAnyPinInput = pin.length > 0 || confirmPin.length > 0;

  const handleCreate = () => {
    const err = validateStaffCreationInputs({
      cleanStaffCode,
      conflictingStaffName: conflictingStaff?.profile.fullName,
      hasAnyPinInput,
      pin,
      confirmPin,
    });
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    createMutation.mutate(
      buildCreateStaffBody({
        personal,
        contacts,
        addresses,
        idProofSlots,
        username,
        password,
        staffCode,
        pin,
        branchId: props.branchId,
        roleId: resolvedRoleId,
      }),
      {
        onSuccess: (created) => {
          if (created?.staffId) {
            toast.success('Staff account created — configure branch role & permission overrides.');
            void navigate({
              to: APP_ROUTES.POS.TEAM.STAFF_DETAIL,
              params: {
                staffId: created.staffId,
              },
              hash: 'branch-access',
            });
            return;
          }
          void navigate({
            to: APP_ROUTES.POS.TEAM.ROOT,
          });
        },
      },
    );
  };

  const errorMessage = validationError ?? createMutation.error?.message ?? null;

  return (
    <div className='space-y-4'>
      {/* Top error alert so validation/server errors are visible at the top of the page */}
      {errorMessage && (
        <div
          role='alert'
          className='flex items-start gap-2.5 rounded-2xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-destructive text-xs'>
          <AlertCircle className='mt-0.5 size-4 shrink-0' />
          <span>{errorMessage}</span>
        </div>
      )}

      <CollapsiblePanelCard
        title='Staff Profile & Regional IDs'
        summary={
          personal.preferredName ||
          personal.fullName ||
          'Personal info, phones, addresses & ID proofs'
        }
        defaultOpen>
        <StaffPersonalInfoSection value={personal} onChange={setPersonal} />
        <StaffContactsSection value={contacts} onChange={setContacts} />
        <StaffAddressesSection value={addresses} onChange={setAddresses} />
        <StaffIdProofsSection slots={idProofSlots} onChange={setIdProofSlots} />
      </CollapsiblePanelCard>

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='text-sm'>POS Sign-In, Role &amp; Keypad PIN</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4 text-xs'>
          <CreateCredentialsSection
            username={username}
            onUsernameChange={setUsername}
            password={password}
            onPasswordChange={setPassword}
            staffCode={staffCode}
            isCodeEditable={staffCodeEditable}
            onToggleCodeEdit={(next) => {
              setStaffCodeEditable(next);
              setValidationError(null);
              if (!next) {
                setStaffCode(computeNextAvailableStaffCode(existingStaffList));
              }
            }}
            onStaffCodeChange={(val) => {
              setValidationError(null);
              setStaffCode(sanitizeDigits(val, STAFF_CODE_MAX_LENGTH));
            }}
            cleanStaffCode={cleanStaffCode}
            conflictingStaffName={conflictingStaff?.profile.fullName}
          />
          <CreateRoleSection
            operationalRoles={operationalRoles}
            catalog={permsQuery.data?.catalog ?? []}
            resolvedRoleId={resolvedRoleId}
            onSelectRole={setRoleId}
          />
          <CreatePinSection
            showPin={showPin}
            onShowPinChange={setShowPin}
            pin={pin}
            onPinChange={(val) => {
              setPin(val);
              setValidationError(null);
            }}
            confirmPin={confirmPin}
            onConfirmPinChange={(val) => {
              setConfirmPin(val);
              setValidationError(null);
            }}
            hasAnyPinInput={hasAnyPinInput}
          />

          {/* Bottom error alert right above the submit bar so errors are immediately visible at scroll bottom */}
          {errorMessage && (
            <div
              role='alert'
              className='flex items-start gap-2.5 rounded-2xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-destructive text-xs'>
              <AlertCircle className='mt-0.5 size-4 shrink-0' />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className='flex items-center justify-end gap-2 pt-1'>
            <Button
              size='sm'
              variant='ghost'
              isDisabled={createMutation.isPending}
              onPress={() =>
                void navigate({
                  to: APP_ROUTES.POS.TEAM.ROOT,
                })
              }>
              <span>Cancel</span>
            </Button>
            <Button
              size='sm'
              isDisabled={
                personal.fullName.trim().length < 2 ||
                !username.trim() ||
                !resolvedRoleId ||
                isStaffCodeUnavailable ||
                createMutation.isPending
              }
              onPress={handleCreate}>
              <UserPlus className='size-3.5' />
              <span>{createMutation.isPending ? 'Creating...' : 'Create Staff Member'}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
