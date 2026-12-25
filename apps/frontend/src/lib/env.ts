// Centralized, typed registry of all Vite environment variables (single source of truth for import.meta.env)
function parseBooleanFlag(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  return defaultValue;
}

function normalizeApiUrl(raw: string | undefined): string {
  const configured = raw?.trim();
  if (configured && configured !== 'http:') {
    return configured.replace(/\/$/, '');
  }
  return 'http://localhost:3000';
}

export interface AppEnvConfig {
  readonly isDev: boolean;
  readonly isProd: boolean;
  readonly isDebug: boolean;
  readonly apiUrl: string;
  readonly syntheticEmailDomain: string;
}

export const env: AppEnvConfig = Object.freeze({
  isDev: Boolean(import.meta.env.DEV),
  isProd: Boolean(import.meta.env.PROD),
  isDebug: Boolean(import.meta.env.DEV) && parseBooleanFlag(import.meta.env.VITE_DEBUG, true),
  apiUrl: normalizeApiUrl(import.meta.env.VITE_API_URL),
  syntheticEmailDomain: (import.meta.env.VITE_SYNTHETIC_EMAIL_DOMAIN ?? 'foodapp.local').trim(),
});

// Single combined gate: active only when running in Vite DEV mode AND VITE_DEBUG is enabled
export const IS_DEV_DEBUG = env.isDev && env.isDebug;
