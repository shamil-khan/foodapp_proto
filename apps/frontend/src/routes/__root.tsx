import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  type ErrorComponentProps,
  Link,
  Outlet,
  redirect,
} from '@tanstack/react-router';
import { AppToaster } from '@/components/ui/app-toaster';
import { DevWipeButton } from '@/components/ui/dev-wipe-button';
import { PwaReloadPrompt } from '@/components/ui/pwa-reload-prompt';
import { ActorSource, authStore } from '@/lib/auth-store';
import { logger } from '@/logger';

export interface RouterContext {
  queryClient: QueryClient;
  auth: typeof authStore;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: ({ context, location }) => {
    const lock = context.auth.getTerminalLock();
    if (lock?.isLocked && !location.pathname.startsWith('/pos')) {
      const session = context.auth.getSession();
      throw redirect({
        to: session?.actorSource === ActorSource.POS_STAFF ? '/pos' : '/pos/login',
      });
    }
  },
  component: RootLayout,
  errorComponent: RootErrorBoundary,
});

function RootLayout() {
  return (
    <div className='min-h-dvh bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-foreground'>
      <Outlet />
      <AppToaster />
      <PwaReloadPrompt />
    </div>
  );
}

function RootErrorBoundary({ error, reset }: ErrorComponentProps) {
  const message = error instanceof Error ? error.message : String(error);
  const isTerminalLocked = Boolean(authStore.getTerminalLock()?.isLocked);
  logger.error('Unhandled route error: {message}', {
    message,
  });

  return (
    <main className='mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 p-6'>
      <div className='space-y-3 rounded-3xl border border-destructive/40 bg-card p-6'>
        <h1 className='font-bold text-destructive text-lg'>Something went wrong</h1>
        <p className='text-muted-foreground text-sm'>{message}</p>
        <div className='flex gap-3 pt-2'>
          <button
            type='button'
            onClick={reset}
            className='rounded-full bg-primary px-4 py-2 font-medium text-primary-foreground text-sm'>
            Try Again
          </button>
          <Link
            to={isTerminalLocked ? '/pos' : '/'}
            className='rounded-full border border-border px-4 py-2 font-medium text-sm'>
            {isTerminalLocked ? 'Back to POS' : 'Go Home'}
          </Link>
          <DevWipeButton
            label='Dev: Wipe All & Go Home'
            className='rounded-full border border-destructive/40 bg-destructive/10 px-4 py-2 font-medium text-destructive text-sm'
          />
        </div>
      </div>
    </main>
  );
}
