import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { NUMERIC_OTP_PATTERN, OTP_CODE_LENGTH, sanitizeDigits } from '@/lib/numeric-input';

export interface SixDigitOtpInputProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly maxLength?: number;
  readonly showSeparator?: boolean;
  readonly masked?: boolean;
  readonly revealed?: boolean;
  readonly ariaLabel?: string;
  readonly disabled?: boolean;
  readonly slotClassName?: string;
  readonly containerClassName?: string;
}

// Reusable 6-digit numeric shadcn InputOTP wrapper with optional password-style masking
export function SixDigitOtpInput(props: SixDigitOtpInputProps) {
  const length = props.maxLength ?? OTP_CODE_LENGTH;
  const shouldMask = Boolean(props.masked) && !props.revealed;
  const displayValue = shouldMask ? '•'.repeat(props.value.length) : props.value;

  const handleChange = (raw: string) => {
    if (!shouldMask) {
      props.onChange(sanitizeDigits(raw, length));
      return;
    }

    // Reconcile masked display edits (append/paste/backspace) back to real numeric digits
    if (raw.length < props.value.length) {
      props.onChange(props.value.slice(0, raw.length));
      return;
    }
    const addedDigits = sanitizeDigits(raw.replaceAll('•', ''), length - props.value.length);
    if (addedDigits.length > 0) {
      props.onChange(`${props.value}${addedDigits}`.slice(0, length));
    }
  };

  return (
    <InputOTP
      maxLength={length}
      inputMode='numeric'
      pattern={shouldMask ? undefined : NUMERIC_OTP_PATTERN}
      aria-label={props.ariaLabel}
      disabled={props.disabled}
      containerClassName={props.containerClassName}
      value={displayValue}
      onChange={handleChange}>
      {props.showSeparator ? (
        <>
          <InputOTPGroup>
            <InputOTPSlot index={0} className={props.slotClassName} />
            <InputOTPSlot index={1} className={props.slotClassName} />
            <InputOTPSlot index={2} className={props.slotClassName} />
          </InputOTPGroup>
          <InputOTPSeparator />
          <InputOTPGroup>
            <InputOTPSlot index={3} className={props.slotClassName} />
            <InputOTPSlot index={4} className={props.slotClassName} />
            <InputOTPSlot index={5} className={props.slotClassName} />
          </InputOTPGroup>
        </>
      ) : (
        <InputOTPGroup>
          <InputOTPSlot index={0} className={props.slotClassName} />
          <InputOTPSlot index={1} className={props.slotClassName} />
          <InputOTPSlot index={2} className={props.slotClassName} />
          <InputOTPSlot index={3} className={props.slotClassName} />
          <InputOTPSlot index={4} className={props.slotClassName} />
          <InputOTPSlot index={5} className={props.slotClassName} />
        </InputOTPGroup>
      )}
    </InputOTP>
  );
}
