import { createRouter } from '@tanstack/react-router';
import { authStore } from '@/lib/auth-store';
import { queryClient } from '@/lib/query-client';
import { logger } from '@/logger';
import { routeTree } from './routeTree.gen';

export function createAppRouter() {
  return createRouter({
    routeTree,
    context: {
      queryClient,
      auth: authStore,
    },
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: ({ error, reset }) => {
      logger.error('TanStack Router route error caught', {
        path: window.location.pathname,
        error,
      });
      return (
        <div className='mx-auto max-w-lg space-y-4 p-8'>
          <h1 className='font-bold text-destructive text-lg'>Route Render Error</h1>
          <pre className='overflow-x-auto rounded-2xl bg-muted p-4 text-xs'>
            {error instanceof Error
              ? `${error.name}: ${error.message}\n${error.stack ?? ''}`
              : String(error)}
          </pre>
          <button
            type='button'
            onClick={() => reset()}
            className='rounded-full bg-primary px-4 py-2 font-medium text-primary-foreground text-xs'>
            Retry Route
          </button>
        </div>
      );
    },
  });
}

export const router = createAppRouter();

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
