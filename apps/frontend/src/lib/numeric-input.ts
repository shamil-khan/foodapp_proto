import { REGEXP_ONLY_DIGITS } from 'input-otp';

// Centralized numeric-only validation, sanitization, and POS PIN/OTP length constants
export const NUMERIC_OTP_PATTERN = REGEXP_ONLY_DIGITS;

export const STAFF_PIN_LENGTH = 6;

export const OTP_CODE_LENGTH = 6;

export const STATION_NUMBER_LENGTH = 4;

export const STAFF_CODE_MIN_LENGTH = 2;

export const STAFF_CODE_MAX_LENGTH = 12;

export function isAsciiDigitChar(ch: string): boolean {
  if (ch.length !== 1) return false;
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

export function sanitizeDigits(raw: string, maxLength?: number): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch && isAsciiDigitChar(ch)) {
      out += ch;
      if (maxLength !== undefined && out.length >= maxLength) {
        break;
      }
    }
  }
  return out;
}

export function isValidStaffPin(pin: string): boolean {
  return pin.length === STAFF_PIN_LENGTH && sanitizeDigits(pin).length === STAFF_PIN_LENGTH;
}

export const PHONE_MAX_LENGTH = 24;

// Permits international phone characters only: digits (0-9), leading '+', spaces, and '-'
export function sanitizePhoneInput(raw: string, maxLength: number = PHONE_MAX_LENGTH): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (!ch) continue;
    const isAllowed =
      isAsciiDigitChar(ch) || ch === ' ' || ch === '-' || (ch === '+' && out.length === 0);
    if (isAllowed) {
      out += ch;
      if (out.length >= maxLength) break;
    }
  }
  return out;
}
