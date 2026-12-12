import { Delete, KeyRound } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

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

  const appendDigit = useCallback(
    (digit: string) => {
      if (activeField === 'STAFF_CODE') {
        setStaffCode((prev) => (prev.length < 12 ? `${prev}${digit}` : prev));
        return;
      }
      setPin((prev) => (prev.length < 6 ? `${prev}${digit}` : prev));
    },
    [
      activeField,
    ],
  );

  const handleBackspace = useCallback(() => {
    if (activeField === 'STAFF_CODE') {
      setStaffCode((prev) => prev.slice(0, -1));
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

  const canSubmit = staffCode.length >= 2 && pin.length >= 4 && pin.length <= 6 && !props.isPending;

  const handleKeyboardSubmit = useCallback(() => {
    if (activeField === 'STAFF_CODE') {
      if (staffCode.length >= 2) {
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

      if (/^[0-9]$/.test(event.key)) {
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
      <div className='grid grid-cols-2 gap-2.5'>
        <button
          type='button'
          onClick={() => setActiveField('STAFF_CODE')}
          className={`rounded-3xl border p-3 text-left transition ${
            activeField === 'STAFF_CODE'
              ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
              : 'border-border bg-muted/40'
          }`}>
          <span className='block font-medium text-[11px] text-muted-foreground uppercase tracking-wide'>
            1. Staff ID Code
          </span>
          <span className='mt-1 block font-bold font-mono text-xl tracking-wider'>
            {staffCode || '---'}
          </span>
        </button>

        <button
          type='button'
          onClick={() => setActiveField('PIN')}
          className={`rounded-3xl border p-3 text-left transition ${
            activeField === 'PIN'
              ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
              : 'border-border bg-muted/40'
          }`}>
          <span className='block font-medium text-[11px] text-muted-foreground uppercase tracking-wide'>
            2. Numeric PIN
          </span>
          <span className='mt-1 block font-bold font-mono text-xl tracking-widest'>
            {pin ? '•'.repeat(pin.length) : '••••'}
          </span>
        </button>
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
          isDisabled={staffCode.length < 2}
          onPress={() => setActiveField('PIN')}>
          Next: Enter PIN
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
