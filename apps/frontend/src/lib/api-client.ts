import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from '@/api/schema.generated';
import { env, IS_DEV_DEBUG } from '@/lib/env';
import { logger } from '@/logger';
import { authStore } from './auth-store';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues?: readonly {
    readonly path: string;
    readonly message: string;
  }[];

  constructor(
    status: number,
    code: string,
    message: string,
    issues?: readonly {
      readonly path: string;
      readonly message: string;
    }[],
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

/**
 * Use same-origin relative `/api` in Vite dev so `pos-{brand}.localhost:5173` forwards the
 * original Host header and shares `HttpOnly` `pos_device_token` cookies cleanly.
 */
function resolveApiBaseUrl(): string {
  if (IS_DEV_DEBUG && typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost')) {
      return '';
    }
  }
  return env.apiUrl;
}

export const API_BASE_URL = resolveApiBaseUrl();

// Resolves relative /uploads/... asset paths against API_BASE_URL when running outside Vite proxy
export function resolveAssetUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  return API_BASE_URL ? `${API_BASE_URL}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}` : rawUrl;
}

const requestPayloads = new WeakMap<Request, unknown>();

async function captureRequestBody(request: Request): Promise<unknown> {
  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) {
    return undefined;
  }
  try {
    const raw = await request.clone().text();
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return raw;
    }
  } catch {
    return undefined;
  }
}

async function cloneJsonSafe(response: Response): Promise<unknown> {
  try {
    return (await response.clone().json()) as unknown;
  } catch {
    return undefined;
  }
}

function parseApiErrorResponse(
  response: Response,
  body: unknown,
): {
  code: string;
  message: string;
  issues?: readonly {
    readonly path: string;
    readonly message: string;
  }[];
} {
  let code = `HTTP_${response.status}`;
  let message = response.statusText || 'Unexpected server error';
  const payload = body as
    | {
        code?: string;
        error?:
          | string
          | {
              code?: string;
              message?: string;
            };
        message?: string;
        issues?: Array<{
          path: string;
          message: string;
        }>;
      }
    | undefined;

  if (typeof payload?.error === 'object' && payload.error !== null) {
    return {
      code: payload.error.code ?? code,
      message: payload.error.message ?? message,
    };
  }

  if (payload?.code) code = payload.code;
  if (Array.isArray(payload?.issues) && payload.issues.length > 0) {
    const formatted = payload.issues.map((i) => `${i.path || 'body'}: ${i.message}`).join('; ');
    return {
      code,
      message: `${payload.error ?? 'Validation error'} (${formatted})`,
      issues: payload.issues,
    };
  }
  if (typeof payload?.error === 'string') {
    message = payload.error;
  } else if (payload?.message) {
    message = payload.message;
  }

  return {
    code,
    message,
  };
}

const posMiddleware: Middleware = {
  async onRequest({ request }) {
    const session = authStore.getSession();
    if (session?.token) {
      request.headers.set('Authorization', `Bearer ${session.token}`);
    }
    if (session?.activeSupportTicketId) {
      request.headers.set('X-Support-Ticket-Id', session.activeSupportTicketId);
    }

    const captured = await captureRequestBody(request);
    const nextRequest = request.signal
      ? request
      : new Request(request, {
          signal: AbortSignal.timeout(10_000),
        });
    if (captured !== undefined) {
      requestPayloads.set(nextRequest, captured);
    }
    return nextRequest;
  },

  async onResponse({ request, response }) {
    const body = await cloneJsonSafe(response);

    if (response.ok) {
      logger.info('API request succeeded: {method} {url} -> {status}', {
        method: request.method,
        url: request.url,
        status: response.status,
        requestBody: requestPayloads.get(request),
        responseBody: body,
      });
      return response;
    }

    const { code, message, issues } = parseApiErrorResponse(response, body);

    logger.warning('API request failed: {method} {url} -> {status} ({code})', {
      method: request.method,
      url: request.url,
      status: response.status,
      code,
      message,
      requestBody: requestPayloads.get(request),
      responseBody: body,
      issues,
    });

    if (response.status === 401 && navigator.onLine) {
      await authStore.clearSession();
    }

    throw new ApiClientError(response.status, code, message, issues);
  },
};

export const api = createClient<paths>({
  baseUrl: API_BASE_URL,
  credentials: 'include',
});

api.use(posMiddleware);
