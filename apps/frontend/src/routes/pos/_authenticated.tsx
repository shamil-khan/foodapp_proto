import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';
import {
  BookOpen,
  Building2,
  Calculator,
  ChefHat,
  ClipboardList,
  DoorOpen,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  type LucideIcon,
  Menu,
  MonitorSmartphone,
  Receipt,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Permission } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { api } from '@/lib/api-client';
import { ActorSource, type AuthSession, authStore } from '@/lib/auth-store';
import { usePosOfflineSync } from '@/lib/use-pos-sync';

interface PosNavItem {
  readonly to:
    | '/pos'
    | '/pos/register'
    | '/pos/orders'
    | '/pos/kds'
    | '/pos/kiosk'
    | '/pos/branches'
    | '/pos/catalog'
    | '/pos/team'
    | '/pos/billing'
    | '/pos/support';
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: LucideIcon;
  readonly isVisible: () => boolean;
}

const POS_NAV_ITEMS: readonly PosNavItem[] = [
  {
    to: '/pos',
    label: 'Overview',
    shortLabel: 'Home',
    icon: LayoutDashboard,
    isVisible: () => true,
  },
  {
    to: '/pos/register',
    label: 'POS Register',
    shortLabel: 'Register',
    icon: Calculator,
    isVisible: () => authStore.hasPermission('orders:place'),
  },
  {
    to: '/pos/orders',
    label: 'Orders Board',
    shortLabel: 'Orders',
    icon: ClipboardList,
    isVisible: () => authStore.hasPermission('orders:read'),
  },
  {
    to: '/pos/kds',
    label: 'Kitchen Display',
    shortLabel: 'KDS',
    icon: ChefHat,
    isVisible: () => authStore.hasPermission('orders:read'),
  },
  {
    to: '/pos/kiosk',
    label: 'Self-Order Kiosk',
    shortLabel: 'Kiosk',
    icon: MonitorSmartphone,
    isVisible: () => true,
  },
  {
    to: '/pos/branches',
    label: 'Brand Branches',
    shortLabel: 'Branches',
    icon: Building2,
    isVisible: () => authStore.hasAnyPermission('branch:status:manage', 'brand:branches:create'),
  },
  {
    to: '/pos/catalog',
    label: 'Menu & Pricing',
    shortLabel: 'Catalog',
    icon: BookOpen,
    isVisible: () =>
      authStore.hasAnyPermission(
        'catalog:items:manage',
        'catalog:price:update',
        'catalog:price:approve',
        'pricing:policy:manage',
      ),
  },
  {
    to: '/pos/team',
    label: 'Team & Roles',
    shortLabel: 'Team',
    icon: Users,
    isVisible: () =>
      authStore.hasAnyPermission('staff:roles:manage', 'staff:manage', 'pos:devices:pair'),
  },
  {
    to: '/pos/billing',
    label: 'Ledger & Payouts',
    shortLabel: 'Billing',
    icon: Receipt,
    isVisible: () => authStore.hasPermission('ledger:read'),
  },
  {
    to: '/pos/support',
    label: 'JIT Support',
    shortLabel: 'Support',
    icon: LifeBuoy,
    isVisible: () => authStore.hasPermission('brand:support:authorize'),
  },
];

export const Route = createFileRoute('/pos/_authenticated')({
  beforeLoad: async ({ context }) => {
    const session = context.auth.getSession();

    if (!session || session.actorSource !== ActorSource.POS_STAFF || !session.brandId) {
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

function PosMobileLeftDrawer(props: {
  readonly session: AuthSession;
  readonly navItems: readonly PosNavItem[];
  readonly onSwitchBranch: (branchId: string) => void;
  readonly onEndShift: () => void;
  readonly onUnlockDevice: () => void;
  readonly canUnlockDevice: boolean;
}) {
  return (
    <SheetTrigger>
      <Button variant='outline' size='sm' className='gap-1.5 rounded-full md:hidden'>
        <Menu className='size-4' />
        <span className='text-xs'>Menu</span>
      </Button>
      <SheetContent side='left' className='w-72'>
        <SheetHeader className='border-b border-border pb-4'>
          <SheetTitle className='truncate'>{props.session.brandHandle ?? 'FoodApp POS'}</SheetTitle>
          <SheetDescription className='truncate'>
            {props.session.name} • {props.session.role}
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-4 overflow-y-auto px-4 py-3'>
          {(props.session.assignedBranches?.length ?? 0) > 1 && (
            <div className='space-y-1'>
              <label
                htmlFor='mobile-branch-select'
                className='px-2 font-medium text-[11px] text-muted-foreground uppercase tracking-wide'>
                Active Branch
              </label>
              <select
                id='mobile-branch-select'
                value={props.session.activeBranchId ?? ''}
                onChange={(e) => props.onSwitchBranch(e.target.value)}
                className='h-9 w-full rounded-full border border-input bg-background px-3 text-xs'>
                {props.session.assignedBranches?.map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.branchName} ({b.city})
                  </option>
                ))}
              </select>
            </div>
          )}

          <nav className='flex flex-col gap-1'>
            {props.navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  activeProps={{
                    className: 'bg-primary text-primary-foreground font-semibold',
                  }}
                  inactiveProps={{
                    className: 'text-foreground hover:bg-muted',
                  }}
                  className='flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition-colors'>
                  <Icon className='size-4 shrink-0' />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <SheetFooter className='border-t border-border pt-3'>
          <Button variant='outline' size='sm' className='w-full gap-2' onPress={props.onEndShift}>
            <Lock className='size-3.5' />
            <span>Lock / Switch Staff</span>
          </Button>
          {props.canUnlockDevice && (
            <Button
              variant='ghost'
              size='sm'
              className='w-full gap-2 text-muted-foreground'
              onPress={props.onUnlockDevice}>
              <DoorOpen className='size-3.5' />
              <span>Exit Terminal Mode</span>
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </SheetTrigger>
  );
}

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
        role: s.roleName,
        permissions: s.permissions as Permission[],
        assignedBranches: s.assignedBranches,
      });
      await qc.invalidateQueries();
    },
  });

  const handleEndShift = async () => {
    try {
      await api.POST('/api/pos/auth/logout');
    } catch {
      // Ignore network errors when locking shift offline
    } finally {
      await authStore.clearSession();
      await navigate({
        to: '/pos/login',
        replace: true,
      });
    }
  };

  const handleUnlockDevice = async () => {
    const confirmed = window.confirm(
      'Unpair this device from the branch? A manager OTP will be required to pair it again.',
    );
    if (!confirmed) return;
    try {
      await api.POST('/api/pos/device/unpair');
    } catch {
      // Clear local terminal state even if offline
    }
    await authStore.unlockTerminal();
    await navigate({
      to: '/pos/login',
      replace: true,
    });
  };

  const visibleNavItems = POS_NAV_ITEMS.filter((item) => item.isVisible());
  const canUnlockDevice = authStore.hasPermission('pos:devices:pair');

  return (
    <div className='flex min-h-dvh flex-col'>
      <header className='sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border bg-muted/95 px-3 py-2.5 backdrop-blur-md md:px-4'>
        <div className='flex min-w-0 items-center gap-2'>
          <PosMobileLeftDrawer
            session={session}
            navItems={visibleNavItems}
            onSwitchBranch={(id) => switchBranchMutation.mutate(id)}
            onEndShift={() => void handleEndShift()}
            onUnlockDevice={() => void handleUnlockDevice()}
            canUnlockDevice={canUnlockDevice}
          />

          <span className='truncate font-semibold text-xs md:hidden'>
            {session.activeBranchKey ?? session.brandHandle ?? 'POS'}
          </span>

          <nav className='hidden flex-wrap items-center gap-1 md:flex'>
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  activeProps={{
                    className: 'bg-background text-foreground shadow-xs font-semibold',
                  }}
                  inactiveProps={{
                    className: 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                  }}
                  className='inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors'>
                  <Icon className='size-3.5 shrink-0' />
                  <span>{item.shortLabel}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className='flex shrink-0 items-center gap-1.5 md:gap-2'>
          {(session.assignedBranches?.length ?? 0) > 1 && (
            <select
              aria-label='Active Branch'
              value={session.activeBranchId ?? ''}
              onChange={(e) => switchBranchMutation.mutate(e.target.value)}
              className='hidden rounded-full border border-input bg-background px-2.5 py-1 text-xs md:inline-block'>
              {session.assignedBranches?.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.branchName} ({b.city})
                </option>
              ))}
            </select>
          )}

          <Badge variant={isOnline ? 'secondary' : 'destructive'} className='gap-1'>
            {isOnline ? <Wifi className='size-3' /> : <WifiOff className='size-3' />}
            <span className='hidden sm:inline'>{isOnline ? 'Online' : 'Offline'}</span>
          </Badge>

          {pendingCount > 0 && (
            <Button
              size='xs'
              className='gap-1'
              onPress={() => void flushPending()}
              isDisabled={isSyncing}>
              <RefreshCw className='size-3' />
              <span>Sync ({pendingCount})</span>
            </Button>
          )}

          <span className='hidden text-muted-foreground text-xs lg:inline'>
            {session.name} ({session.role})
          </span>

          <Button
            variant='outline'
            size='xs'
            className='hidden gap-1 md:inline-flex'
            onPress={() => void handleEndShift()}>
            <Lock className='size-3' />
            <span>Lock</span>
          </Button>

          {canUnlockDevice && (
            <Button
              variant='ghost'
              size='xs'
              className='hidden gap-1 md:inline-flex'
              onPress={() => void handleUnlockDevice()}>
              <DoorOpen className='size-3' />
              <span className='hidden xl:inline'>Exit Terminal</span>
            </Button>
          )}
        </div>
      </header>

      <main className='flex-1 p-3 sm:p-4'>
        <Outlet />
      </main>
    </div>
  );
}
