import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';
import { Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';
import { usePosOfflineSync } from '@/lib/use-pos-sync';

export const Route = createFileRoute('/pos/_authenticated')({
  beforeLoad: async ({ context }) => {
    const session = context.auth.getSession();

    if (!session || session.actorSource !== ActorSource.POS_STAFF || !session.restaurantId) {
      throw redirect({
        to: '/pos/login',
      });
    }

    if (navigator.onLine) {
      try {
        await api.GET('/api/me');
      } catch {
        throw redirect({
          to: '/pos/login',
        });
      }
    }

    return {
      session,
    };
  },
  component: AuthenticatedPosLayout,
});

function AuthenticatedPosLayout() {
  const { session } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { isOnline, isSyncing, pendingCount, flushPending } = usePosOfflineSync(
    session.activeBranchId,
  );

  const switchBranchMutation = useMutation({
    mutationFn: async (targetBranchId: string) => {
      const { data } = await api.POST('/api/pos/auth/switch-branch', {
        body: {
          targetBranchId,
        },
      });
      if (!data) throw new Error('Failed to switch branch');
      return data;
    },
    onSuccess: async (res) => {
      const s = res.staff;
      await authStore.setSession({
        ...session,
        token: res.token,
        activeBranchId: s.activeBranchId,
        activeBranchKey: s.activeBranchKey,
        roleId: s.roleId,
        role: s.role,
        permissions: s.permissions,
        assignedBranches: s.assignedBranches,
      });
      await qc.invalidateQueries();
    },
  });

  const handleEndShift = async () => {
    try {
      await api.POST('/api/pos/auth/logout');
    } finally {
      await authStore.clearSession();
      await navigate({
        to: '/pos/login',
      });
    }
  };

  const handleUnlockDevice = async () => {
    await authStore.unlockTerminal();
    await navigate({
      to: '/',
    });
  };
  const canUnlockDevice = authStore.hasAnyPermission(
    'brand:branches:create',
    'branch:status:manage',
    'staff:roles:manage',
  );

  return (
    <div className='flex min-h-dvh flex-col'>
      <header className='sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted px-4 py-3'>
        <nav className='flex flex-wrap items-center gap-1.5'>
          <Link
            to='/pos'
            className='rounded-full px-3 py-1 text-xs font-semibold hover:bg-background'>
            Overview
          </Link>
          {authStore.hasPermission('orders:place') && (
            <Link
              to='/pos/register'
              className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
              Register
            </Link>
          )}
          {authStore.hasPermission('orders:read') && (
            <>
              <Link
                to='/pos/orders'
                className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
                Orders
              </Link>
              <Link
                to='/pos/kds'
                className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
                KDS
              </Link>
            </>
          )}
          <Link
            to='/pos/kiosk'
            className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
            Kiosk
          </Link>
          {authStore.hasAnyPermission('branch:status:manage', 'brand:branches:create') && (
            <Link
              to='/pos/branches'
              className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
              Branches
            </Link>
          )}
          {authStore.hasAnyPermission(
            'catalog:items:manage',
            'catalog:price:update',
            'catalog:price:approve',
            'pricing:policy:manage',
          ) && (
            <Link
              to='/pos/catalog'
              className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
              Catalog
            </Link>
          )}
          {authStore.hasAnyPermission('staff:roles:manage', 'staff:manage') && (
            <Link
              to='/pos/team'
              className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
              Team
            </Link>
          )}
          {authStore.hasPermission('ledger:read') && (
            <Link
              to='/pos/billing'
              className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
              Billing
            </Link>
          )}
          {authStore.hasPermission('brand:support:authorize') && (
            <Link
              to='/pos/support'
              className='rounded-full px-3 py-1 text-xs font-medium hover:bg-background'>
              Support
            </Link>
          )}
        </nav>

        <div className='flex flex-wrap items-center gap-2'>
          {(session.assignedBranches?.length ?? 0) > 1 && (
            <select
              aria-label='Active Branch'
              value={session.activeBranchId ?? ''}
              onChange={(e) => switchBranchMutation.mutate(e.target.value)}
              className='rounded-full border border-input bg-background px-3 py-1 text-xs'>
              {session.assignedBranches?.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.branchName} ({b.city})
                </option>
              ))}
            </select>
          )}

          <Badge variant={isOnline ? 'secondary' : 'destructive'}>
            {isOnline ? <Wifi className='size-3' /> : <WifiOff className='size-3' />}
            {isOnline ? 'Online' : 'Offline'}
          </Badge>

          {pendingCount > 0 && (
            <Button size='xs' onPress={() => void flushPending()} isDisabled={isSyncing}>
              Sync ({pendingCount})
            </Button>
          )}

          <span className='text-xs text-muted-foreground'>
            {session.name} ({session.role})
          </span>
          <Button variant='outline' size='xs' onPress={handleEndShift}>
            Lock / Switch Staff
          </Button>
          {canUnlockDevice && (
            <Button variant='ghost' size='xs' onPress={handleUnlockDevice}>
              Exit Terminal Mode
            </Button>
          )}
        </div>
      </header>

      <main className='flex-1 p-4'>
        <Outlet />
      </main>
    </div>
  );
}
