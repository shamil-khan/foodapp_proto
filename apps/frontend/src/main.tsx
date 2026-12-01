import { QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { authStore } from '@/lib/auth-store';
import { customerBasketStore } from '@/lib/customer-basket-store';
import { customerPreferencesStore } from '@/lib/idb-customer-store';
import { queryClient } from '@/lib/query-client';
import { logger } from '@/logger';
import { routeTree } from './routeTree.gen';
import '@/index.css';

const router = createRouter({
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

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

async function bootstrap() {
  await Promise.all([
    authStore.hydrate(),
    customerBasketStore.hydrate(),
    customerPreferencesStore.hydrateAndResolveLocation(),
  ]);

  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('Root element #root not found');
  }

  createRoot(rootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

void bootstrap();
