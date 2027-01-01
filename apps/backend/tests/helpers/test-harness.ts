import { createApp } from '@/app';
import { type RequestContext, rootContainer } from '@/container';
import { runWithAmbientScope } from '@/core/di/core-tokens';
import { AppLogger } from '@/logger';
import { ApiTestClient } from './api-client';

export type RootTestScope = ReturnType<typeof rootContainer.createScope>;

// Creates a scoped DI container for the given RequestContext and guarantees disposal
export async function withScopedServices<T>(
  request: RequestContext,
  work: (scope: RootTestScope) => Promise<T>,
): Promise<T> {
  const scope = rootContainer.createScope({
    request,
    log: new AppLogger(request.requestId),
  });
  try {
    return await runWithAmbientScope(scope, () => work(scope));
  } finally {
    await scope.dispose();
  }
}

// Wraps createApp().request inside ApiTestClient so integration and smoke tests share one typed client
export function createInProcessHttpClient(): ApiTestClient {
  const app = createApp();
  return new ApiTestClient('http://localhost:3000', (pathOrUrl, init) => {
    const url = new URL(pathOrUrl, 'http://localhost:3000');
    return Promise.resolve(app.request(`${url.pathname}${url.search}`, init));
  });
}
