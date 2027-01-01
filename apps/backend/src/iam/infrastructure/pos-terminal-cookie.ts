import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { env } from '@/config/env';

const POS_DEVICE_COOKIE_NAME = 'pos_device_token';
const DEVICE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

function isLocalhostHost(rawHost?: string | null): boolean {
  if (!rawHost) return true;
  const hostOnly = rawHost.split(',')[0]?.trim().split(':')[0]?.toLowerCase() ?? '';
  return hostOnly === 'localhost' || hostOnly.endsWith('.localhost') || hostOnly === '127.0.0.1';
}

export class PosTerminalCookieService {
  getDeviceToken(c: Context): string | null {
    return (
      getCookie(c, POS_DEVICE_COOKIE_NAME) ?? c.req.header('X-Pos-Device-Token')?.trim() ?? null
    );
  }

  issueDeviceCookie(c: Context, rawDeviceToken: string): void {
    const host = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? '';
    const isLocal = isLocalhostHost(host) || !env.isProduction;

    setCookie(c, POS_DEVICE_COOKIE_NAME, rawDeviceToken, {
      httpOnly: true,
      secure: !isLocal,
      sameSite: 'Strict',
      path: '/',
      maxAge: DEVICE_COOKIE_MAX_AGE_SECONDS,
    });
  }

  clearDeviceCookie(c: Context): void {
    deleteCookie(c, POS_DEVICE_COOKIE_NAME, {
      path: '/',
    });
  }
}
