import { type Hook, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { AppEnv } from '@/container';
import type { DomainError } from '@/core/domain/result';
import { AppLogger } from '@/logger';

const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

export const CountryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z]{2}$/,
    'Must be a valid 2-letter ISO 3166-1 alpha-2 country code (e.g., GB, US, PK)',
  )
  .openapi({
    example: 'GB',
  });

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Must be a 3-letter ISO 4217 currency code (e.g., GBP, USD, PKR)')
  .refine((code) => SUPPORTED_CURRENCIES.has(code), {
    message: 'Unsupported ISO 4217 currency code.',
  })
  .openapi({
    example: 'GBP',
  });

export const ValidationIssueSchema = z
  .object({
    path: z.string(),
    message: z.string(),
  })
  .openapi('ValidationIssue');

/**
 * Standardized 400 Bad Request envelope aligned with `Result<T, DomainError>` responses.
 */
export const ValidationErrorResponseSchema = z
  .object({
    code: z.literal('VALIDATION_ERROR'),
    error: z.string(),
    issues: z.array(ValidationIssueSchema),
  })
  .openapi('ValidationErrorResponse');

export const DomainErrorResponseSchema = z
  .object({
    code: z.string().optional(),
    error: z.string(),
  })
  .openapi('DomainErrorResponse');

export const SuccessFlagResponseSchema = z
  .object({
    success: z.literal(true),
  })
  .openapi('SuccessFlagResponse');

/**
 * Reusable pagination query parameters with Zod v4 numeric coercion (`?skip=0&take=20`).
 */
export const PaginationQuerySchema = z.object({
  skip: z.coerce
    .number()
    .int()
    .min(0)
    .optional()
    .openapi({
      param: {
        name: 'skip',
        in: 'query',
      },
      example: 0,
    }),
  take: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .openapi({
      param: {
        name: 'take',
        in: 'query',
      },
      example: 20,
    }),
});

/**
 * Maps a typed DomainError `Result` failure to the standard OpenAPI error status union
 * (`400 | 401 | 403 | 404 | 409`) declared across all OpenAPIHono route definitions.
 */
export function mapDomainErrorToHttp(c: Context<AppEnv>, error: DomainError) {
  const payload = {
    code: error.code,
    error: error.message,
  };
  if (error.statusCode === 401) return c.json(payload, 401);
  if (error.statusCode === 403) return c.json(payload, 403);
  if (error.statusCode === 404) return c.json(payload, 404);
  if (error.statusCode === 409) return c.json(payload, 409);
  return c.json(payload, 400);
}

/**
 * Global OpenAPIHono `defaultHook` intercepting Zod validation errors before controllers execute.
 */
export const openApiValidationHook: Hook<unknown, AppEnv, string, Response | undefined> = (
  result,
  c,
) => {
  if (!result.success) {
    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    const log = c.var.di?.get('log') ?? new AppLogger(c.req.header('X-Request-Id') ?? 'validation');
    log.info`VALIDATION_ERROR ${c.req.method} ${c.req.path} target=${result.target} issues=${JSON.stringify(issues)}`;

    return c.json(
      {
        code: 'VALIDATION_ERROR' as const,
        error: 'Invalid request payload or parameters',
        issues,
      },
      400,
    );
  }
  return undefined;
};
