import { cors } from 'hono/cors';
import { env } from '@/config/env';

export function getAllowedOrigins(): string[] {
  return [
    ...env.frontendOrigins,
  ];
}

export function isAllowedOrigin(origin: string): boolean {
  const allowed = env.frontendOrigins;
  if (allowed.includes(origin)) return true;

  // Allow local tenant subdomains such as http://pizza-hut.localhost:5173 or http://pos-pizza-hut.localhost:5173
  if (!env.isProduction) {
    try {
      const parsed = new URL(origin);
      if (parsed.hostname.endsWith('.localhost') || parsed.hostname === 'localhost') {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export const apiCorsMiddleware = cors({
  origin: (origin) => {
    if (!origin) return getAllowedOrigins()[0] ?? 'http://localhost:5173';
    return isAllowedOrigin(origin) ? origin : null;
  },
  allowMethods: [
    'GET',
    'POST',
    'PUT',
    'PATCH',
    'DELETE',
    'OPTIONS',
  ],
  allowHeaders: [
    'Content-Type',
    'Authorization',
    'X-Request-Id',
    'X-Support-Ticket-Id',
    'Idempotency-Key',
    'X-Pos-Device-Token',
    'X-Enforce-Device-Gate',
  ],
  exposeHeaders: [
    'set-auth-token',
    'X-Request-Id',
  ],
  credentials: true,
  maxAge: 86400,
});
