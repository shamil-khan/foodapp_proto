import { describe, expect, it } from 'vitest';
import {
  generateDeviceCode,
  generateDeviceSecretToken,
  generatePairingCode,
  generateSixDigitOtp,
  hashDeviceSecretToken,
  hashNumericPin,
  hashOtpCode,
  isIpInCidrList,
  normalizePairingCode,
  resolvePosHostBrandHandle,
  validateNumericPin,
  validateStaffCode,
  verifyNumericPin,
  verifyOtpCode,
} from '@/iam/domain/device-pairing';

describe('iam.device-pairing-pin — Subdomain Tenant Extraction, OTP/PIN Crypto & CIDR Allowlist', () => {
  it('extracts brand handle strictly from pos-{brand}.* subdomains and ignores non-POS hosts', () => {
    expect(resolvePosHostBrandHandle('pos-pizza-hut.localhost:3001')).toBe('pizza-hut');
    expect(resolvePosHostBrandHandle('POS-ZARAS-KITCHEN.foodapp.co.uk')).toBe('zaras-kitchen');
    expect(resolvePosHostBrandHandle('localhost:3001')).toBeNull();
    expect(resolvePosHostBrandHandle('pizza-hut.localhost:3001')).toBeNull();
    expect(resolvePosHostBrandHandle(null)).toBeNull();
  });

  it('generates and verifies 6-digit OTP hashes and pairing codes', () => {
    const pairingCode = generatePairingCode();
    expect(pairingCode).toMatch(/^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/);
    expect(normalizePairingCode(pairingCode.replace('-', '').toLowerCase())).toBe(pairingCode);

    const otp = generateSixDigitOtp();
    expect(otp).toMatch(/^[0-9]{6}$/);

    const hash = hashOtpCode(otp, 'salt-abc');
    expect(verifyOtpCode(otp, 'salt-abc', hash)).toBe(true);
    expect(verifyOtpCode('000000', 'salt-abc', hash)).toBe(false);
    expect(verifyOtpCode(otp, 'wrong-salt', hash)).toBe(false);
  });

  it('validates and verifies scrypt staff PINs and generates deterministic device token hashes', () => {
    expect(validateStaffCode('101').ok).toBe(true);
    expect(validateStaffCode('1').ok).toBe(false);
    expect(validateStaffCode('abc').ok).toBe(false);

    expect(validateNumericPin('1234').ok).toBe(true);
    expect(validateNumericPin('123456').ok).toBe(true);
    expect(validateNumericPin('123').ok).toBe(false);

    const pinHash = hashNumericPin('2580');
    expect(pinHash.startsWith('scrypt$')).toBe(true);
    expect(verifyNumericPin('2580', pinHash)).toBe(true);
    expect(verifyNumericPin('9999', pinHash)).toBe(false);
    expect(verifyNumericPin('2580', null)).toBe(false);

    const devCode = generateDeviceCode();
    expect(devCode).toMatch(/^TRM-[0-9]{4}[2-9A-HJ-NP-Z]$/);

    const rawToken = generateDeviceSecretToken();
    expect(rawToken).toHaveLength(64);
    expect(hashDeviceSecretToken(rawToken)).toBe(hashDeviceSecretToken(rawToken));
  });

  it('evaluates optional branch CIDR/IP allowlists accurately', () => {
    expect(isIpInCidrList(null, null)).toBe(true);
    expect(isIpInCidrList('203.0.113.42', '')).toBe(true);
    expect(isIpInCidrList('192.168.1.55', '192.168.1.0/24, 10.0.0.5')).toBe(true);
    expect(isIpInCidrList('10.0.0.5', '192.168.1.0/24, 10.0.0.5')).toBe(true);
    expect(isIpInCidrList('192.168.2.10', '192.168.1.0/24')).toBe(false);
    expect(isIpInCidrList(null, '192.168.1.0/24')).toBe(false);
  });
});
