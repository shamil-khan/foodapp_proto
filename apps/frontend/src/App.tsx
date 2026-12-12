import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AnyRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { queryClient as defaultQueryClient } from '@/lib/query-client';
import { router as defaultRouter } from '@/router';

export interface AppProps {
  readonly router?: AnyRouter;
  readonly queryClient?: QueryClient;
}

export function App({ router = defaultRouter, queryClient = defaultQueryClient }: AppProps) {
  return (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>
  );
}

export default App;
