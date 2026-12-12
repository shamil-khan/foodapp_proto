import { cors } from 'hono/cors';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'capacitor://localhost',
  'http://localhost',
];

const POS_LOCALHOST_ORIGIN_REGEX = /^http:\/\/pos-[a-z0-9-]+\.localhost(?::\d+)?$/i;
const POS_HTTPS_SUBDOMAIN_REGEX = /^https:\/\/pos-[a-z0-9-]+\.[a-z0-9.-]+$/i;

export function getAllowedOrigins(): string[] {
  const raw = process.env.FRONTEND_ORIGINS;
  if (!raw || raw.trim().length === 0) {
    return DEFAULT_ALLOWED_ORIGINS;
  }

  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function isAllowedOrigin(origin: string): boolean {
  const allowed = getAllowedOrigins();
  if (allowed.includes(origin)) return true;
  if (POS_LOCALHOST_ORIGIN_REGEX.test(origin)) return true;
  if (POS_HTTPS_SUBDOMAIN_REGEX.test(origin)) return true;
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
