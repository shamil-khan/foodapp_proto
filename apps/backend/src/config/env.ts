// Load workspace .env before reading process.env
import '@foodapp/db';
import * as path from 'node:path';
import type { StorageDriver, StorageEnvironmentOptions } from '@/config/storage/file-storage-port';

export type RawEnv = Record<string, string | undefined>;

// Single code-level defaults (overridable via .env)
export const DEFAULT_STORAGE_DIR = 'uploads';

export const DEFAULT_STORAGE_PUBLIC_PREFIX = '/uploads';

const DEFAULT_FRONTEND_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'capacitor://localhost',
  'http://localhost',
] as const;

// Parses common boolean strings ("true"/"1"/"yes", "false"/"0"/"no") with a typed fallback
function parseBooleanFlag(raw: string | undefined, defaultValue: boolean): boolean {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized) return defaultValue;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  return defaultValue;
}

// Parses a positive base-10 integer or returns the provided fallback
function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

// Normalizes a URL string by trimming whitespace and stripping trailing slashes
function parseBaseUrl(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  return (trimmed || fallback).replace(/\/+$/, '');
}

// Splits comma-separated CORS origins or falls back to local/Capacitor defaults
function parseOriginList(raw: string | undefined): readonly string[] {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_FRONTEND_ORIGINS;
  const origins = trimmed
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : DEFAULT_FRONTEND_ORIGINS;
}

// Requires an explicit secret in production while permitting a local dev default otherwise
function requireProdSecret(
  rawValue: string | undefined,
  envName: string,
  devFallback: string,
  isProduction: boolean,
): string {
  const clean = rawValue?.trim();
  if (clean) return clean;
  if (isProduction) {
    throw new Error(`FATAL: ${envName} must be set in production.`);
  }
  return devFallback;
}

// Parses local-disk or S3-compatible file storage settings
export function readStorageConfig(rawEnv: RawEnv = process.env): StorageEnvironmentOptions {
  const rawDriver = (rawEnv.STORAGE_DRIVER ?? 'local').trim().toLowerCase();
  const driver: StorageDriver = rawDriver === 's3' ? 's3' : 'local';

  const rawDir = (rawEnv.STORAGE_DIR ?? '').trim();
  const localRootDir = rawDir
    ? path.resolve(rawDir)
    : path.resolve(process.cwd(), DEFAULT_STORAGE_DIR);

  const rawPrefix = (rawEnv.STORAGE_PUBLIC_PREFIX ?? DEFAULT_STORAGE_PUBLIC_PREFIX).trim();
  const withLeadingSlash = rawPrefix.startsWith('/') ? rawPrefix : `/${rawPrefix}`;
  const localPublicPrefix = withLeadingSlash.replace(/\/+$/, '') || DEFAULT_STORAGE_PUBLIC_PREFIX;

  return {
    driver,
    localRootDir,
    localPublicPrefix,
    staffSubdir: 'staff',
    s3Endpoint: (rawEnv.STORAGE_ENDPOINT ?? '').trim(),
    s3Region: (rawEnv.STORAGE_REGION ?? 'auto').trim(),
    s3Bucket: (rawEnv.STORAGE_BUCKET ?? 'foodapp-uploads').trim(),
    s3AccessKeyId: (rawEnv.STORAGE_ACCESS_KEY_ID ?? '').trim(),
    s3SecretAccessKey: (rawEnv.STORAGE_SECRET_ACCESS_KEY ?? '').trim(),
    s3PublicBaseUrl: (rawEnv.STORAGE_PUBLIC_BASE_URL ?? '').trim(),
  };
}

export interface BackendEnvConfig {
  readonly nodeEnv: string;
  readonly isProduction: boolean;
  readonly isDevelopment: boolean;
  readonly isTest: boolean;
  readonly isDevDebug: boolean;
  readonly enableTestLogs: boolean;
  readonly logToFile: boolean;
  readonly allowDevAuthShortcuts: boolean;
  readonly port: number;
  readonly minPasswordLength: number;
  readonly frontendOrigins: readonly string[];
  readonly authSecret: string;
  readonly deliveryWebhookSecret: string;
  readonly enforceDevicePairing: boolean;
  readonly problemBaseUrl: string;
  readonly courierTrackingBaseUrl: string;
  readonly syntheticEmailDomain: string;
  readonly storage: StorageEnvironmentOptions;
}

// Builds an immutable, validated backend configuration snapshot from raw environment variables
export function readBackendEnv(rawEnv: RawEnv = process.env): BackendEnvConfig {
  const nodeEnv = (rawEnv.NODE_ENV ?? 'development').trim() || 'development';
  const isProduction = nodeEnv === 'production';
  const isDevelopment = nodeEnv === 'development';
  const isTest = nodeEnv === 'test' || Boolean(rawEnv.VITEST);
  const isDevDebug = !isProduction && parseBooleanFlag(rawEnv.DEBUG, true);
  const enableTestLogs = isTest && parseBooleanFlag(rawEnv.TEST_LOG_ENABLED, false);

  return Object.freeze({
    nodeEnv,
    isProduction,
    isDevelopment,
    isTest,
    isDevDebug,
    enableTestLogs,
    // Strictly avoid file logging in cloud deployments (stream to stdout/stderr only); defaults to !isProduction
    // and can be forced via LOG_TO_FILE=true only when testing production locally (or TEST_LOG_ENABLED=true in tests)
    logToFile: isTest ? enableTestLogs : parseBooleanFlag(rawEnv.LOG_TO_FILE, !isProduction),
    allowDevAuthShortcuts: !isProduction,
    port: parsePositiveInt(rawEnv.PORT, 3000),
    minPasswordLength: parsePositiveInt(rawEnv.MIN_PASSWORD_LENGTH, 6),
    frontendOrigins: parseOriginList(rawEnv.FRONTEND_ORIGINS),
    authSecret: requireProdSecret(
      rawEnv.BETTER_AUTH_SECRET,
      'BETTER_AUTH_SECRET',
      'dev_pos_secret_change_in_prod',
      isProduction,
    ),
    deliveryWebhookSecret: requireProdSecret(
      rawEnv.DELIVERY_WEBHOOK_SECRET,
      'DELIVERY_WEBHOOK_SECRET',
      'dev_delivery_webhook_secret_change_in_prod',
      isProduction,
    ),
    enforceDevicePairing: parseBooleanFlag(rawEnv.POS_ENFORCE_DEVICE_PAIRING, isProduction),
    problemBaseUrl: parseBaseUrl(rawEnv.PROBLEM_BASE_URL, 'https://foodapp.local'),
    courierTrackingBaseUrl: parseBaseUrl(rawEnv.COURIER_TRACKING_BASE_URL, 'https://foodapp.local'),
    syntheticEmailDomain: (rawEnv.SYNTHETIC_EMAIL_DOMAIN ?? 'foodapp.local').trim(),
    storage: readStorageConfig(rawEnv),
  });
}

// Load local apps/backend/.env if present (root .env is already loaded by @foodapp/db)
try {
  process.loadEnvFile?.(path.resolve(process.cwd(), '.env'));
} catch {
  // Ignore when apps/backend/.env does not exist
}

// Singleton configuration frozen at startup and registered in coreContainer as CORE_TOKENS.ENV
export const env: BackendEnvConfig = readBackendEnv();

// Evaluates device-pairing enforcement dynamically while keeping all process.env access inside config/env.ts
export function isDevicePairingGateEnforced(): boolean {
  return parseBooleanFlag(process.env.POS_ENFORCE_DEVICE_PAIRING, env.enforceDevicePairing);
}
