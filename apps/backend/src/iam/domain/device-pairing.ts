import * as crypto from 'node:crypto';
import { DomainError, err, ok, type Result } from '@/core/domain/result';

const POS_HOST_PATTERN = /^pos-([a-z0-9-]+)\./i;
const PAIRING_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Extracts `brandHandle` from `pos-{brandHandle}.{domain}` or `pos-{brandHandle}.localhost:5173`.
 * Returns `null` when the host is not a POS tenant subdomain.
 */
export function resolvePosHostBrandHandle(rawHostHeader?: string | null): string | null {
  if (!rawHostHeader) return null;
  const hostOnly = rawHostHeader.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? '';
  if (!hostOnly) return null;
  const match = POS_HOST_PATTERN.exec(hostOnly);
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function generatePairingCode(): string {
  const pick = () => PAIRING_ALPHABET[crypto.randomInt(0, PAIRING_ALPHABET.length)] ?? '2';
  const left = `${pick()}${pick()}${pick()}`;
  const right = `${pick()}${pick()}${pick()}`;
  return `${left}-${right}`;
}

export function normalizePairingCode(rawCode: string): string {
  const clean = rawCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.length === 6) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 6)}`;
  }
  return rawCode.trim().toUpperCase();
}

export function generateDeviceCode(): string {
  const num = crypto.randomInt(1000, 9999);
  const suffix = PAIRING_ALPHABET[crypto.randomInt(0, PAIRING_ALPHABET.length)] ?? 'A';
  return `TRM-${num}${suffix}`;
}

export function generateDeviceSecretToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashDeviceSecretToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(otp: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${otp.trim()}`).digest('hex');
}

export function verifyOtpCode(otp: string, salt: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtpCode(otp, salt), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function validateStaffCode(rawCode: string): Result<string> {
  const clean = rawCode.trim();
  if (!/^[0-9]{2,12}$/.test(clean)) {
    return err(
      new DomainError(
        'INVALID_STAFF_CODE',
        'Staff code must be 2 to 12 numeric digits (e.g., 101).',
        400,
      ),
    );
  }
  return ok(clean);
}

export function validateNumericPin(rawPin: string): Result<string> {
  const clean = rawPin.trim();
  if (!/^[0-9]{4,6}$/.test(clean)) {
    return err(
      new DomainError('INVALID_PIN_FORMAT', 'Staff PIN must be 4 to 6 numeric digits.', 400),
    );
  }
  return ok(clean);
}

export function hashNumericPin(plainPin: string): string {
  const salt = crypto.randomBytes(8).toString('hex');
  const derived = crypto.scryptSync(plainPin.trim(), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyNumericPin(plainPin: string, storedHash: string | null): boolean {
  const clean = plainPin.trim();
  if (!/^[0-9]{4,6}$/.test(clean) || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = parts[1] ?? '';
  const expectedHex = parts[2] ?? '';
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length === 0) return false;
  const actualBuf = crypto.scryptSync(clean, salt, expectedBuf.length);
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function ipv4ToUint32(ip: string): number | null {
  const clean = ip.trim().replace(/^::ffff:/i, '');
  const parts = clean.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^[0-9]{1,3}$/.test(part)) return null;
    const octet = Number.parseInt(part, 10);
    if (octet < 0 || octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function matchesSingleCidr(clientIp: string, cidrOrIp: string): boolean {
  const trimmed = cidrOrIp.trim();
  if (!trimmed) return false;
  const [rangeIp, prefixRaw] = trimmed.split('/');
  const clientNum = ipv4ToUint32(clientIp);
  const rangeNum = ipv4ToUint32(rangeIp ?? '');
  if (clientNum === null || rangeNum === null) {
    return clientIp.trim() === trimmed;
  }
  if (prefixRaw === undefined) {
    return clientNum === rangeNum;
  }
  const prefix = Number.parseInt(prefixRaw, 10);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  if (prefix === 0) return true;
  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return (clientNum & mask) === (rangeNum & mask);
}

/**
 * Evaluates optional branch IP/CIDR allowlist (`BrandBranch.allowedCidrs`).
 * When `allowedCidrs` is null/empty (default), dynamic ISP IPs are permitted.
 */
export function isIpInCidrList(
  clientIp: string | null | undefined,
  allowedCidrs: string | null,
): boolean {
  if (!allowedCidrs || allowedCidrs.trim().length === 0) {
    return true;
  }
  if (!clientIp || clientIp.trim().length === 0) {
    return false;
  }
  const entries = allowedCidrs
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  if (entries.length === 0) return true;
  return entries.some((entry) => matchesSingleCidr(clientIp, entry));
}
