import { Delete, Eye, KeyRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SixDigitOtpInput } from '@/components/ui/six-digit-otp-input';
import {
  isAsciiDigitChar,
  isValidStaffPin,
  STAFF_CODE_MAX_LENGTH,
  STAFF_CODE_MIN_LENGTH,
  STAFF_PIN_LENGTH,
} from '@/lib/numeric-input';

const KEYPAD_DIGITS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
] as const;

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
}

export function StaffPinKeypad(props: {
  readonly isPending: boolean;
  readonly errorMessage?: string;
  readonly onSubmitPin: (params: { readonly staffCode: string; readonly pin: string }) => void;
}) {
  const [activeField, setActiveField] = useState<'STAFF_CODE' | 'PIN'>('STAFF_CODE');
  const [staffCode, setStaffCode] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);

  const appendDigit = useCallback(
    (digit: string) => {
      if (activeField === 'STAFF_CODE') {
        setStaffCode((prev) => (prev.length < STAFF_CODE_MAX_LENGTH ? `${prev}${digit}` : prev));
        setPin('');
        return;
      }
      setPin((prev) => (prev.length < STAFF_PIN_LENGTH ? `${prev}${digit}` : prev));
    },
    [
      activeField,
    ],
  );

  const handleBackspace = useCallback(() => {
    if (activeField === 'STAFF_CODE') {
      setStaffCode((prev) => prev.slice(0, -1));
      setPin('');
      return;
    }
    if (pin.length > 0) {
      setPin((prev) => prev.slice(0, -1));
    } else {
      setActiveField('STAFF_CODE');
    }
  }, [
    activeField,
    pin.length,
  ]);

  const handleClear = useCallback(() => {
    if (activeField === 'PIN' && pin.length > 0) {
      setPin('');
      return;
    }
    setStaffCode('');
    setPin('');
    setActiveField('STAFF_CODE');
  }, [
    activeField,
    pin.length,
  ]);

  const toggleActiveField = useCallback(() => {
    setActiveField((prev) => (prev === 'STAFF_CODE' ? 'PIN' : 'STAFF_CODE'));
  }, []);

  const canSubmit =
    staffCode.length >= STAFF_CODE_MIN_LENGTH && isValidStaffPin(pin) && !props.isPending;

  const handleKeyboardSubmit = useCallback(() => {
    if (activeField === 'STAFF_CODE') {
      if (staffCode.length >= STAFF_CODE_MIN_LENGTH) {
        setActiveField('PIN');
      }
      return;
    }
    if (canSubmit) {
      props.onSubmitPin({
        staffCode,
        pin,
      });
    }
  }, [
    activeField,
    canSubmit,
    pin,
    props,
    staffCode,
  ]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;

      if (isAsciiDigitChar(event.key)) {
        event.preventDefault();
        appendDigit(event.key);
        return;
      }

      switch (event.key) {
        case 'Backspace':
          event.preventDefault();
          handleBackspace();
          break;
        case 'Escape':
        case 'Delete':
          event.preventDefault();
          handleClear();
          break;
        case 'Enter':
          event.preventDefault();
          handleKeyboardSubmit();
          break;
        case 'Tab':
          event.preventDefault();
          toggleActiveField();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    appendDigit,
    handleBackspace,
    handleClear,
    handleKeyboardSubmit,
    toggleActiveField,
  ]);

  return (
    <div className='space-y-4'>
      <div className='grid gap-2.5 sm:grid-cols-[120px_1fr]'>
        <button
          type='button'
          onClick={() => setActiveField('STAFF_CODE')}
          className={`rounded-3xl border p-3 text-left transition ${
            activeField === 'STAFF_CODE'
              ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
              : 'border-border bg-muted/40'
          }`}>
          <span className='block font-medium text-[11px] text-muted-foreground uppercase tracking-wide'>
            1. Staff ID
          </span>
          <span className='mt-1 block font-bold font-mono text-xl tracking-wider'>
            {staffCode || '---'}
          </span>
        </button>

        {/* biome-ignore lint/a11y/useKeyWithClickEvents: inner SixDigitOtpInput handles keyboard input directly */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: selects PIN entry step on container tap */}
        <div
          onClick={() => setActiveField('PIN')}
          className={`cursor-pointer rounded-3xl border p-3 text-left transition ${
            activeField === 'PIN'
              ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
              : 'border-border bg-muted/40'
          }`}>
          <div className='mb-1.5 flex items-center justify-between gap-1'>
            <span className='font-medium text-[11px] text-muted-foreground uppercase tracking-wide'>
              2. 6-Digit PIN
            </span>
            <button
              type='button'
              aria-label='Hold to reveal PIN'
              onClick={(e) => e.stopPropagation()}
              onPointerDown={() => setShowPin(true)}
              onPointerUp={() => setShowPin(false)}
              onPointerLeave={() => setShowPin(false)}
              onPointerCancel={() => setShowPin(false)}
              onBlur={() => setShowPin(false)}
              className='inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-[11px] text-muted-foreground transition-colors select-none hover:bg-background hover:text-foreground'>
              <Eye className='size-3' />
              <span>Hold</span>
            </button>
          </div>
          <SixDigitOtpInput
            ariaLabel='6-Digit Staff PIN'
            maxLength={STAFF_PIN_LENGTH}
            masked
            revealed={showPin}
            slotClassName='size-8 text-xs font-mono font-semibold'
            value={pin}
            onChange={(val) => {
              setActiveField('PIN');
              setPin(val);
            }}
          />
        </div>
      </div>

      {props.errorMessage && (
        <p className='rounded-2xl bg-destructive/10 p-2.5 text-destructive text-xs'>
          {props.errorMessage}
        </p>
      )}

      <div className='grid grid-cols-3 gap-2'>
        {KEYPAD_DIGITS.map((digit) => (
          <Button
            key={digit}
            type='button'
            variant='outline'
            className='h-12 rounded-2xl font-mono font-semibold text-lg'
            onPress={() => appendDigit(digit)}>
            {digit}
          </Button>
        ))}

        <Button
          type='button'
          variant='ghost'
          className='h-12 rounded-2xl font-medium text-xs'
          onPress={handleClear}>
          Clear
        </Button>

        <Button
          type='button'
          variant='outline'
          className='h-12 rounded-2xl font-mono font-semibold text-lg'
          onPress={() => appendDigit('0')}>
          0
        </Button>

        <Button
          type='button'
          variant='ghost'
          className='h-12 rounded-2xl'
          onPress={handleBackspace}
          aria-label='Backspace'>
          <Delete className='size-5' />
        </Button>
      </div>

      {activeField === 'STAFF_CODE' ? (
        <Button
          type='button'
          className='w-full'
          isDisabled={staffCode.length < STAFF_CODE_MIN_LENGTH}
          onPress={() => setActiveField('PIN')}>
          Next: Enter 6-Digit PIN
        </Button>
      ) : (
        <Button
          type='button'
          className='w-full gap-1.5'
          isDisabled={!canSubmit}
          onPress={() =>
            props.onSubmitPin({
              staffCode,
              pin,
            })
          }>
          <KeyRound className='size-4' />
          <span>{props.isPending ? 'Unlocking Shift...' : 'Start Shift with PIN'}</span>
        </Button>
      )}
    </div>
  );
}
