import { configure, getConsoleSink, getLogger, type LogRecord } from '@logtape/logtape';
import { IS_DEV_DEBUG } from '@/lib/env';

function serializeUnknown(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (value instanceof Error) {
    const errObj: Record<string, unknown> = {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
    for (const [k, v] of Object.entries(value)) {
      errObj[k] = serializeUnknown(v, depth + 1);
    }
    if ('cause' in value && value.cause) {
      errObj.cause = serializeUnknown(value.cause, depth + 1);
    }
    return errObj;
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeUnknown(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serializeUnknown(v, depth + 1);
    }
    return out;
  }
  return value;
}

function formatLogMessage(record: LogRecord): string {
  return record.message
    .map((part) => (typeof part === 'string' ? part : JSON.stringify(serializeUnknown(part))))
    .join('');
}

function devFileSink(record: LogRecord): void {
  if (!IS_DEV_DEBUG || typeof window === 'undefined') {
    return;
  }
  const payload = {
    ts: new Date(record.timestamp).toISOString(),
    level: record.level,
    category: record.category.join('.'),
    url: window.location.href,
    message: formatLogMessage(record),
    properties: serializeUnknown(record.properties),
  };
  void fetch('/__dev_log', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Ignore dev log transport failure
  });
}

// 1. Initialize LogTape configuration (idempotent across HMR reloads)
await configure({
  reset: true,
  sinks: {
    console: getConsoleSink(),
    devFile: devFileSink,
  },
  loggers: [
    {
      category: [
        'app',
      ],
      // Only show debug/info logs during local development
      lowestLevel: IS_DEV_DEBUG ? 'debug' : 'warning',
      sinks: IS_DEV_DEBUG
        ? [
            'console',
            'devFile',
          ]
        : [
            'console',
          ],
    },
  ],
});

// 2. Export the logger instance for use across your components
export const logger = getLogger([
  'app',
]);

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    logger.error('Uncaught window error: {msg}', {
      msg: event.message,
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
      error: serializeUnknown(event.error),
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    logger.error('Unhandled promise rejection', {
      reason: serializeUnknown(event.reason),
    });
  });
}
