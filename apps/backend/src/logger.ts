import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import {
  configure,
  getConsoleSink,
  getLogger,
  type Logger,
  type LogRecord,
  type Sink,
} from '@logtape/logtape';
import { env } from '@/config/env';

const getLogFilename = (): string => {
  const dateStr = new Date().toISOString().split('T')[0];
  return `dev_${dateStr}.log`;
};

const customFormatter = (record: LogRecord): string => {
  const ts = new Date(record.timestamp).toISOString();
  const level = record.level.toUpperCase().slice(0, 3);
  const cat = record.category.join('·');
  const msg = record.message
    .map((part) => (typeof part === 'string' ? part : JSON.stringify(part)))
    .join('');
  const reqTag = record.properties.requestId
    ? ` [RequestID: ${String(record.properties.requestId)}]`
    : '';
  return `${ts} [${level}] ${cat}: ${msg}${reqTag}\n`;
};

// 12-Factor Cloud Logging:
// - Production / Cloud (!env.logToFile): streams strictly to stdout/stderr with zero filesystem writes.
// - Local Dev + Debug (env.logToFile): also appends daily dev_YYYY-MM-DD.log under ./logs.
let loggerConfigured = false;

export const initLogger = async (): Promise<void> => {
  if (loggerConfigured) return;
  loggerConfigured = true;
  const sinks: Record<string, Sink> = {
    console: getConsoleSink({
      formatter: customFormatter,
    }),
  };
  const activeSinks: string[] = [
    'console',
  ];

  if (env.logToFile) {
    const logDir = path.join(process.cwd(), 'logs');
    fs.mkdirSync(logDir, {
      recursive: true,
    });
    const logFilePath = path.join(logDir, getLogFilename());
    sinks.file = (record: LogRecord) => {
      fs.appendFileSync(logFilePath, customFormatter(record), 'utf8');
    };
    activeSinks.push('file');
  }

  await configure({
    contextLocalStorage: new AsyncLocalStorage(),
    sinks,
    loggers: [
      {
        category: [
          'logtape',
          'meta',
        ],
        sinks: [
          'console',
        ],
        lowestLevel: 'warning',
      },
      {
        category: [],
        sinks: activeSinks,
        lowestLevel: env.isDevDebug ? 'debug' : 'info',
      },
    ],
  });
};

// Auto-initialize logger during Vitest runs when TEST_LOG_ENABLED=true
if (env.enableTestLogs) {
  void initLogger();
}

export class AppLogger {
  private readonly logtape: Logger;
  private readonly fallbackRequestId?: string;

  constructor(fallbackRequestId?: string) {
    this.fallbackRequestId = fallbackRequestId;
    this.logtape = getLogger([
      'foodapp',
      'backend',
    ]);
  }

  raw(message: string) {
    const ANSI_ESCAPE_REGEX = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
    const clean = message.replace(ANSI_ESCAPE_REGEX, '');
    const props = this.fallbackRequestId
      ? {
          message: clean,
          requestId: this.fallbackRequestId,
        }
      : {
          message: clean,
        };
    this.logtape.info('{message}', props);
  }

  debug(strings: TemplateStringsArray, ...values: unknown[]) {
    const message = strings.reduce((acc, str, i) => acc + str + String(values[i] ?? ''), '');
    const props = this.fallbackRequestId
      ? {
          message,
          requestId: this.fallbackRequestId,
        }
      : {
          message,
        };
    this.logtape.debug('{message}', props);
  }

  info(strings: TemplateStringsArray, ...values: unknown[]) {
    const message = strings.reduce((acc, str, i) => acc + str + String(values[i] ?? ''), '');
    const props = this.fallbackRequestId
      ? {
          message,
          requestId: this.fallbackRequestId,
        }
      : {
          message,
        };
    this.logtape.info('{message}', props);
  }

  error(strings: TemplateStringsArray, ...values: unknown[]) {
    const message = strings.reduce((acc, str, i) => acc + str + String(values[i] ?? ''), '');
    const props = this.fallbackRequestId
      ? {
          message,
          requestId: this.fallbackRequestId,
        }
      : {
          message,
        };
    this.logtape.error('{message}', props);
  }
}
