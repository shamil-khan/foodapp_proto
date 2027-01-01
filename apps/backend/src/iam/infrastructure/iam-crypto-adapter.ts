import * as crypto from 'node:crypto';
import { type BackendEnvConfig, env } from '@/config/env';
import type { CredentialCrypto } from '@/iam/application/contracts/credential-crypto';
import { PAIRING_ALPHABET } from '@/iam/domain/terminal-pairing';

// Infrastructure adapter housing all Node crypto, random generation, and environment-gated
// seed verification helpers so iam/domain/** remains 100% deterministic and pure.
export class IamCryptoAdapter implements CredentialCrypto {
  private readonly config: BackendEnvConfig;

  constructor(config: BackendEnvConfig = env) {
    this.config = config;
  }

  // Generates a 6-character human-readable pairing code (e.g., ABC-234)
  generatePairingCode(): string {
    const pick = () => PAIRING_ALPHABET[crypto.randomInt(0, PAIRING_ALPHABET.length)] ?? '2';
    const left = `${pick()}${pick()}${pick()}`;
    const right = `${pick()}${pick()}${pick()}`;
    return `${left}-${right}`;
  }

  // Generates a unique terminal display code (e.g., TRM-4821A)
  generateDeviceCode(): string {
    const num = crypto.randomInt(1000, 9999);
    const suffix = PAIRING_ALPHABET[crypto.randomInt(0, PAIRING_ALPHABET.length)] ?? 'A';
    return `TRM-${num}${suffix}`;
  }

  // Generates a 256-bit hex secret stored in the HttpOnly pos_device_token cookie
  generateDeviceSecretToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  // Derives the deterministic SHA-256 lookup hash for a terminal device secret
  hashDeviceSecretToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  // Generates a 6-digit numeric OTP code for terminal pairing verification
  generateSixDigitOtp(): string {
    return String(crypto.randomInt(100000, 1000000));
  }

  // Generates a random 128-bit hex salt for OTP hashing
  generateOtpSalt(): string {
    return crypto.randomBytes(16).toString('hex');
  }

  // Computes a salted SHA-256 digest of a 6-digit pairing OTP
  hashOtpCode(otp: string, salt: string): string {
    return crypto.createHash('sha256').update(`${salt}:${otp.trim()}`).digest('hex');
  }

  // Constant-time verification of a submitted pairing OTP against its salted hash
  verifyOtpCode(otp: string, salt: string, expectedHash: string): boolean {
    const actual = Buffer.from(this.hashOtpCode(otp, salt), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  }

  // Hashes a 4-6 digit staff keypad PIN with random salt + scrypt
  hashNumericPin(plainPin: string): string {
    const salt = crypto.randomBytes(8).toString('hex');
    const derived = crypto.scryptSync(plainPin.trim(), salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }

  // Constant-time verification of a 4-6 digit staff keypad PIN
  verifyNumericPin(plainPin: string, storedHash: string | null): boolean {
    const clean = plainPin.trim();
    if (!/^[0-9]{4,6}$/.test(clean) || !storedHash) return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = parts[1] ?? '';
    const expectedHex = parts[2] ?? '';
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (expectedBuf.length === 0) return false;
    const actualBuf = crypto.scryptSync(clean, salt, expectedBuf.length);
    return (
      actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)
    );
  }

  // Hashes initial staff login password with random salt + scrypt
  hashStaffPassword(plainPassword: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
    return `${salt}:${derivedKey}`;
  }

  // Constant-time scrypt password verification (retaining dev-only '$2' mock seed bypass)
  verifyStaffPasswordHash(plainPassword: string, storedHash: string | null): boolean {
    if (!plainPassword || !storedHash) return false;
    const parts = storedHash.split(':');
    if (parts.length === 2) {
      const salt = parts[0] ?? '';
      const keyHex = parts[1] ?? '';
      if (!salt || !keyHex) return false;
      const keyBuffer = Buffer.from(keyHex, 'hex');
      const derivedKey = crypto.scryptSync(plainPassword, salt, keyBuffer.length);
      return (
        keyBuffer.length === derivedKey.length && crypto.timingSafeEqual(keyBuffer, derivedKey)
      );
    }
    if (this.config.allowDevAuthShortcuts && storedHash.startsWith('$2')) {
      return plainPassword.length >= this.config.minPasswordLength;
    }
    return false;
  }
}

export const iamCrypto = new IamCryptoAdapter();
