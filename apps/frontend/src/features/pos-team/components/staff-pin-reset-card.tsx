import { Eye, KeyRound, RotateCcw, Save, ShieldCheck, UserCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SixDigitOtpInput } from '@/components/ui/six-digit-otp-input';
import { useSetStaffPinMutation } from '@/features/pos-team/api/pos-team-api';
import {
  isValidStaffPin,
  STAFF_CODE_MAX_LENGTH,
  STAFF_CODE_MIN_LENGTH,
  STAFF_PIN_LENGTH,
  sanitizeDigits,
} from '@/lib/numeric-input';

interface PendingPinChangeItem {
  readonly id: string;
  readonly label: string;
  readonly onRevert: () => void;
}

function PendingPinUpdatesBar(props: {
  readonly items: readonly PendingPinChangeItem[];
  readonly isPending: boolean;
  readonly onCancelAll: () => void;
  readonly onSave: () => void;
}) {
  return (
    <div className='space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3.5'>
      <div className='flex flex-wrap items-center gap-1.5'>
        <span className='mr-1 font-semibold text-xs'>Pending Sign-In &amp; PIN Updates:</span>
        {props.items.map((item) => (
          <span
            key={item.id}
            className='inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 font-medium text-xs'>
            <span>{item.label}</span>
            <button
              type='button'
              aria-label={`Undo ${item.label}`}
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
        <Button size='sm' isDisabled={props.isPending} onPress={props.onSave}>
          <Save className='size-3.5' />
          <span>{props.isPending ? 'Updating...' : 'Save Keypad PIN'}</span>
        </Button>
      </div>
    </div>
  );
}

function validatePinSubmission(params: {
  readonly cleanCode: string;
  readonly pin: string;
  readonly confirmPin: string;
}): string | null {
  if (params.cleanCode.length < STAFF_CODE_MIN_LENGTH) {
    return `Staff code must be at least ${STAFF_CODE_MIN_LENGTH} digits.`;
  }
  if (!isValidStaffPin(params.pin)) {
    return `New PIN must be exactly ${STAFF_PIN_LENGTH} digits.`;
  }
  if (!isValidStaffPin(params.confirmPin)) {
    return `Confirm PIN must be exactly ${STAFF_PIN_LENGTH} digits.`;
  }
  if (params.pin !== params.confirmPin) {
    return 'New PIN and Confirm PIN do not match.';
  }
  return null;
}

function buildPendingPinItems(params: {
  readonly cleanCode: string;
  readonly committedStaffCode: string;
  readonly pin: string;
  readonly confirmPin: string;
  readonly onRevertCode: () => void;
  readonly onRevertPin: () => void;
}): PendingPinChangeItem[] {
  const items: PendingPinChangeItem[] = [];
  if (params.cleanCode !== params.committedStaffCode.trim()) {
    items.push({
      id: 'staff-code',
      label: `Staff Code: #${params.committedStaffCode || 'None'} → #${params.cleanCode || 'None'}`,
      onRevert: params.onRevertCode,
    });
  }
  if (params.pin.length > 0 || params.confirmPin.length > 0) {
    items.push({
      id: 'keypad-pin',
      label: `New 6-Digit PIN (${params.pin.length}/${STAFF_PIN_LENGTH} digits)`,
      onRevert: params.onRevertPin,
    });
  }
  return items;
}

export function StaffPinResetCard(props: {
  readonly staffId: string;
  readonly username?: string | null;
  readonly email?: string | null;
  readonly hasPinConfigured?: boolean;
  readonly initialStaffCode: string;
  readonly onSaved: (message: string) => void;
}) {
  const [pinEditorOpen, setPinEditorOpen] = useState(false);
  const [staffCode, setStaffCode] = useState(props.initialStaffCode);
  const [committedStaffCode, setCommittedStaffCode] = useState(props.initialStaffCode);
  const [pinConfigured, setPinConfigured] = useState(Boolean(props.hasPinConfigured));
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (props.initialStaffCode) {
      setStaffCode(props.initialStaffCode);
      setCommittedStaffCode(props.initialStaffCode);
    }
  }, [
    props.initialStaffCode,
  ]);

  useEffect(() => {
    if (props.hasPinConfigured !== undefined) {
      setPinConfigured(Boolean(props.hasPinConfigured));
    }
  }, [
    props.hasPinConfigured,
  ]);

  const pinMutation = useSetStaffPinMutation(props.staffId);

  const resetFormState = () => {
    setStaffCode(committedStaffCode);
    setPin('');
    setConfirmPin('');
    setShowPin(false);
    setValidationError(null);
    pinMutation.reset();
  };

  const cleanCode = staffCode.trim();
  const pendingItems = buildPendingPinItems({
    cleanCode,
    committedStaffCode,
    pin,
    confirmPin,
    onRevertCode: () => {
      setStaffCode(committedStaffCode);
      setValidationError(null);
    },
    onRevertPin: () => {
      setPin('');
      setConfirmPin('');
      setValidationError(null);
    },
  });

  const handleSavePin = () => {
    const err = validatePinSubmission({
      cleanCode,
      pin,
      confirmPin,
    });
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError(null);
    pinMutation.mutate(
      {
        staffCode: cleanCode || undefined,
        pin,
      },
      {
        onSuccess: (res) => {
          const nextCode = res?.staffCode ?? cleanCode;
          setCommittedStaffCode(nextCode);
          setStaffCode(nextCode);
          setPinConfigured(true);
          setPin('');
          setConfirmPin('');
          setShowPin(false);
          setPinEditorOpen(false);
          props.onSaved('Keypad PIN updated.');
        },
      },
    );
  };

  const isCodeLocked = Boolean(committedStaffCode.trim());
  const activeError = validationError ?? pinMutation.error?.message ?? null;
  const signInIdentifier = props.username?.trim() || props.email?.trim() || 'Not configured';
  return (
    <Card size='sm'>
      <CardHeader>
        <CardTitle className='text-sm'>POS Register Sign-In &amp; Keypad PIN</CardTitle>
        <CardDescription className='text-xs'>
          Staff use their numeric Staff Code and 6-digit PIN to unlock counter tills and approve
          floor overrides.
        </CardDescription>
        <CardAction className='flex items-center gap-2'>
          <Badge variant={pinConfigured ? 'default' : 'outline'} className='gap-1'>
            <ShieldCheck className='size-3' />
            <span>{pinConfigured ? 'PIN Ready' : 'No PIN Set'}</span>
          </Badge>
          {!pinEditorOpen && (
            <Button
              size='xs'
              variant='outline'
              onPress={() => {
                setPinEditorOpen(true);
                resetFormState();
              }}>
              <KeyRound className='size-3.5' />
              <span>Reset PIN</span>
            </Button>
          )}
        </CardAction>
      </CardHeader>

      <CardContent className='space-y-4 text-xs'>
        <div className='grid gap-3 rounded-2xl border border-border/60 bg-muted/25 p-3.5 sm:grid-cols-2'>
          <div className='flex items-center gap-2.5'>
            <UserCheck className='size-4 shrink-0 text-muted-foreground' />
            <div className='min-w-0'>
              <p className='text-[11px] text-muted-foreground'>Sign-In Username</p>
              <p className='truncate font-mono font-semibold'>{signInIdentifier}</p>
            </div>
          </div>
          <div className='flex items-center gap-2.5'>
            <KeyRound className='size-4 shrink-0 text-muted-foreground' />
            <div className='min-w-0'>
              <p className='text-[11px] text-muted-foreground'>Keypad Staff Code</p>
              <p className='truncate font-mono font-semibold'>
                {committedStaffCode ? `#${committedStaffCode}` : 'Not assigned'}
              </p>
            </div>
          </div>
        </div>

        {pinEditorOpen && (
          <div className='space-y-4 border-t border-border pt-3'>
            {activeError && (
              <p className='rounded-2xl bg-destructive/10 px-3 py-2 text-destructive text-xs'>
                {activeError}
              </p>
            )}

            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div className='max-w-xl flex-1 space-y-1.5'>
                <label htmlFor='edit-staff-code' className='block font-medium'>
                  Numeric Staff Code (2–12 digits)
                </label>
                <Input
                  id='edit-staff-code'
                  inputMode='numeric'
                  readOnly={isCodeLocked}
                  value={staffCode}
                  onChange={(e) => {
                    setStaffCode(sanitizeDigits(e.target.value, STAFF_CODE_MAX_LENGTH));
                    setValidationError(null);
                  }}
                  placeholder='102'
                  className={`w-36 font-mono ${isCodeLocked ? 'cursor-default bg-muted/60 text-muted-foreground' : ''}`}
                />
                <p className='text-[11px] text-muted-foreground leading-relaxed'>
                  {isCodeLocked
                    ? 'Permanent numeric till badge ID — cannot be updated once assigned.'
                    : 'Assign a unique 2–12 digit till badge ID — cannot be updated once assigned.'}
                </p>
              </div>

              <button
                type='button'
                aria-label='Hold to show PIN'
                onPointerDown={() => setShowPin(true)}
                onPointerUp={() => setShowPin(false)}
                onPointerLeave={() => setShowPin(false)}
                onPointerCancel={() => setShowPin(false)}
                onBlur={() => setShowPin(false)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-medium text-xs transition-colors select-none ${showPin ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-muted/60 text-foreground hover:bg-muted'}`}>
                <Eye className='size-3.5' />
                <span>{showPin ? 'Showing PIN' : 'Hold to Show PIN'}</span>
              </button>
            </div>

            <div className='flex flex-wrap items-start gap-6'>
              <div className='space-y-1.5'>
                <span className='block font-medium'>New 6-Digit PIN</span>
                <SixDigitOtpInput
                  ariaLabel='New 6-Digit PIN'
                  maxLength={STAFF_PIN_LENGTH}
                  masked
                  revealed={showPin}
                  value={pin}
                  onChange={(val) => {
                    setPin(val);
                    setValidationError(null);
                  }}
                />
              </div>
              <div className='space-y-1.5'>
                <span className='block font-medium'>Confirm 6-Digit PIN</span>
                <SixDigitOtpInput
                  ariaLabel='Confirm 6-Digit PIN'
                  maxLength={STAFF_PIN_LENGTH}
                  masked
                  revealed={showPin}
                  value={confirmPin}
                  onChange={(val) => {
                    setConfirmPin(val);
                    setValidationError(null);
                  }}
                />
              </div>
            </div>

            <p className='text-[11px] text-muted-foreground leading-relaxed'>
              Personal 6-digit secret passcode entered after the Staff Code to unlock counter tills
              and authorize floor overrides.
            </p>

            {pendingItems.length > 0 ? (
              <PendingPinUpdatesBar
                items={pendingItems}
                isPending={pinMutation.isPending}
                onCancelAll={() => {
                  resetFormState();
                  setPinEditorOpen(false);
                }}
                onSave={handleSavePin}
              />
            ) : (
              <div className='flex items-center justify-end gap-2 pt-1'>
                <Button
                  size='sm'
                  variant='ghost'
                  isDisabled={pinMutation.isPending}
                  onPress={() => {
                    resetFormState();
                    setPinEditorOpen(false);
                  }}>
                  Close
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
