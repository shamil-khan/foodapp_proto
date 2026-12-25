import type { ErrorHandler } from 'hono';
import { env } from '@/config/env';
import type { AppEnv } from '@/container';
import { DomainError } from '@/core/domain/result';
import { AppError } from '@/errors';
import { AppLogger } from '@/logger';

export const globalErrorHandler: ErrorHandler<AppEnv> = async (err, c) => {
  let log: AppLogger;
  try {
    log = c.var.di.get('log');
  } catch {
    log = new AppLogger(c.req.header('X-Request-Id') ?? 'unhandled-error');
  }

  if (err instanceof DomainError) {
    log.info`Domain error caught [${err.code}]: ${err.message}`;
    return c.json(
      {
        code: err.code,
        error: err.message,
      },
      err.statusCode as 400 | 401 | 403 | 404 | 409 | 500,
    );
  }

  let status = 500;
  let code = 'INTERNAL_SERVER_ERROR';
  let message = 'An unexpected runtime error occurred.';

  if (err instanceof AppError) {
    status = err.status;
    code = err.errorCode;
    message = err.message;
    log.info`Operational warning caught [${code}]: ${err.message}`;
  } else {
    log.error`CRITICAL UNCAUGHT EXCEPTION: ${err.stack || err.message}`;
    if (env.isDevelopment) {
      message = err.message;
    }
  }

  return c.json(
    {
      success: false,
      error: {
        code,
        message,
        timestamp: new Date().toISOString(),
      },
    },
    status as 500,
  );
};
