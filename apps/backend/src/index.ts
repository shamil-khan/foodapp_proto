import { serve } from '@hono/node-server';
import { withContext } from '@logtape/logtape';
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { requestId } from 'hono/request-id';
import { createApp } from '@/app';
import { env } from '@/config/env';
import { type AppEnv, rootContainer } from '@/container';
import { globalErrorHandler } from '@/errorHandler';
import { AppLogger, initLogger } from '@/logger';

await initLogger();
const bootLog = new AppLogger('startup');
const httpLog = new AppLogger();

const redis = rootContainer.get('redis');
if (!redis.isOpen) {
  await redis.connect();
}

function formatJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'null';
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return trimmed;
  }
}

const rootApp = new Hono<AppEnv>();

rootApp.use('*', requestId());
rootApp.use('*', async (c, next) => {
  return withContext(
    {
      requestId: c.get('requestId'),
    },
    next,
  );
});

rootApp.use(
  '*',
  logger((str) => {
    httpLog.raw(str);
  }),
);

rootApp.use('/api/*', async (c, next) => {
  const reqType = c.req.header('content-type') ?? '';
  let reqRaw = '';
  if (reqType.includes('application/json') && c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    try {
      reqRaw = await c.req.raw.clone().text();
    } catch {
      reqRaw = '';
    }
  }

  await next();

  const resType = c.res.headers.get('content-type') ?? '';
  let resRaw = '';
  if (resType.includes('application/json')) {
    try {
      resRaw = await c.res.clone().text();
    } catch {
      resRaw = '';
    }
  }

  if (reqRaw || resRaw) {
    httpLog.info`HTTP_JSON ${c.req.method} ${c.req.path} -> ${c.res.status}\nRequest:\n${formatJsonBlock(reqRaw)}\nResponse:\n${formatJsonBlock(resRaw)}`;
  }
});

const apiApp = createApp({
  enableRuntimeMiddleware: true,
});
rootApp.route('/', apiApp);

rootApp.onError(globalErrorHandler);

serve(
  {
    fetch: rootApp.fetch,
    port: env.port,
  },
  (info) => {
    bootLog.info`Hono DDD Backend running at http://localhost:${info.port}`;
  },
);
