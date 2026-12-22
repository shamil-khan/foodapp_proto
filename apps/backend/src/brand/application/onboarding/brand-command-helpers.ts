import * as crypto from 'node:crypto';

// Hashes a plain staff password using a 16-byte random salt and scrypt
export function hashStaffPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

// Converts a brand, city, or branch label into a lowercase URL-safe slug
export function slugifyKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Platform-reserved top-level route segments disallowed as brand handles
export const RESERVED_BRAND_HANDLES = new Set([
  'register',
  'admin',
  'auth',
  'me',
]);
