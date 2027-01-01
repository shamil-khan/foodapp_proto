import { api } from '@/lib/api-client';
import { API_ROUTES } from '@/lib/api-routes';
import { authStore } from '@/lib/auth-store';
import { customerBasketStore } from '@/lib/customer-basket-store';
import { IS_DEV_DEBUG } from '@/lib/env';

export { IS_DEV_DEBUG };

/**
 * Extracts `brandHandle` from `pos-{brandHandle}.{domain}` or `{brandHandle}.localhost` (in dev/debug).
 * Returns `''` when the host is not a tenant subdomain.
 */
export function inferPosSubdomainHandle(): string {
  if (typeof window === 'undefined') return '';
  const host = window.location.hostname.toLowerCase();
  const posMatch = /^pos-([a-z0-9-]+)\./.exec(host);
  if (posMatch?.[1]) return posMatch[1];
  if (IS_DEV_DEBUG && host.endsWith('.localhost')) {
    const sub = host.slice(0, -'.localhost'.length);
    if (sub && sub !== 'www' && sub !== 'admin' && sub !== 'platform') return sub;
  }
  return '';
}

// Returns true when local Vite dev proxy should handle relative /api requests
export function isLocalDevProxyHost(): boolean {
  if (!IS_DEV_DEBUG || typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host === 'localhost' || host.endsWith('.localhost');
}

async function clearBrowserCookies(): Promise<void> {
  if (!('cookieStore' in window) || !window.cookieStore) return;
  const cookies = await window.cookieStore.getAll().catch(() => []);
  await Promise.allSettled(
    cookies.map((c) => (c.name ? window.cookieStore.delete(c.name) : Promise.resolve())),
  );
}

async function clearIndexedDbDatabases(): Promise<void> {
  if (!('indexedDB' in window) || typeof window.indexedDB.databases !== 'function') return;
  const dbs = await window.indexedDB.databases().catch(() => []);
  for (const db of dbs) {
    if (db.name) window.indexedDB.deleteDatabase(db.name);
  }
}

async function clearCacheStorage(): Promise<void> {
  if (!('caches' in window)) return;
  const keys = await window.caches.keys().catch(() => []);
  await Promise.allSettled(keys.map((k) => window.caches.delete(k)));
}

// Dev-only full browser reset: clears HttpOnly cookies, storage, IndexedDB, Cookie Store & caches
export async function wipeBrowserDebugState(): Promise<void> {
  if (!IS_DEV_DEBUG) return;

  await Promise.allSettled([
    api.POST(API_ROUTES.DEVICES.UNPAIR),
    api.POST(API_ROUTES.AUTH.POS_LOGOUT),
    authStore.unlockTerminal(),
    customerBasketStore.clearBasket(),
  ]);

  if (typeof window === 'undefined') return;

  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    // Ignore storage errors
  }

  await Promise.allSettled([
    clearBrowserCookies(),
    clearIndexedDbDatabases(),
    clearCacheStorage(),
  ]);

  window.location.assign('/');
}
