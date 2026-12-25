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
import { useState, useSyncExternalStore } from 'react';
import type { Permission } from '@/api/types';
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
import { useBrandStaffQuery } from '@/features/pos-team/api/pos-team-api';
import { api, resolveAssetUrl } from '@/lib/api-client';
import { API_ROUTES } from '@/lib/api-routes';
import { APP_ROUTES, type PosStaticRoutePath } from '@/lib/app-routes';
import { ActorSource, type AuthSession, authStore } from '@/lib/auth-store';
import { type AccessSpec, AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';
import { usePosOfflineSync } from '@/lib/use-pos-sync';

interface PosNavItem {
  readonly to: PosStaticRoutePath;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: LucideIcon;
  readonly accessSpec: AccessSpec;
}

const POS_NAV_ITEMS: readonly PosNavItem[] = [
  {
    to: APP_ROUTES.POS.HOME,
    label: 'Overview',
    shortLabel: 'Home',
    icon: LayoutDashboard,
    accessSpec: AccessSpecs.always(),
  },
  {
    to: APP_ROUTES.POS.REGISTER,
    label: 'POS Register',
    shortLabel: 'Register',
    icon: Calculator,
    accessSpec: AccessSpecs.has(PERMISSIONS.ORDERS_PLACE),
  },
  {
    to: APP_ROUTES.POS.ORDERS,
    label: 'Orders Board',
    shortLabel: 'Orders',
    icon: ClipboardList,
    accessSpec: AccessSpecs.has(PERMISSIONS.ORDERS_READ),
  },
  {
    to: APP_ROUTES.POS.KDS,
    label: 'Kitchen Display',
    shortLabel: 'KDS',
    icon: ChefHat,
    accessSpec: AccessSpecs.has(PERMISSIONS.ORDERS_READ),
  },
  {
    to: APP_ROUTES.POS.KIOSK,
    label: 'Self-Order Kiosk',
    shortLabel: 'Kiosk',
    icon: MonitorSmartphone,
    accessSpec: AccessSpecs.always(),
  },
  {
    to: APP_ROUTES.POS.BRANCHES,
    label: 'Brand Branches',
    shortLabel: 'Branches',
    icon: Building2,
    accessSpec: AccessSpecs.anyOf([
      PERMISSIONS.BRANCH_STATUS_MANAGE,
      PERMISSIONS.BRAND_BRANCHES_CREATE,
    ]),
  },
  {
    to: APP_ROUTES.POS.CATALOG,
    label: 'Menu & Pricing',
    shortLabel: 'Catalog',
    icon: BookOpen,
    accessSpec: AccessSpecs.anyOf([
      PERMISSIONS.CATALOG_MENU_MANAGE,
      PERMISSIONS.CATALOG_PRICE_UPDATE,
      PERMISSIONS.CATALOG_PRICE_APPROVE,
      PERMISSIONS.PRICING_POLICY_MANAGE,
    ]),
  },
  {
    to: APP_ROUTES.POS.TEAM.ROOT,
    label: 'Team & Roles',
    shortLabel: 'Team',
    icon: Users,
    accessSpec: AccessSpecs.anyOf([
      PERMISSIONS.STAFF_ROLES_MANAGE,
      PERMISSIONS.STAFF_MANAGE,
      PERMISSIONS.POS_DEVICES_PAIR,
    ]),
  },
  {
    to: APP_ROUTES.POS.BILLING,
    label: 'Ledger & Payouts',
    shortLabel: 'Billing',
    icon: Receipt,
    accessSpec: AccessSpecs.has(PERMISSIONS.LEDGER_READ),
  },
  {
    to: APP_ROUTES.POS.SUPPORT,
    label: 'JIT Support',
    shortLabel: 'Support',
    icon: LifeBuoy,
    accessSpec: AccessSpecs.has(PERMISSIONS.BRAND_SUPPORT_AUTHORIZE),
  },
];

function haveSamePermissions(a: readonly Permission[], b: readonly Permission[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((perm) => setB.has(perm));
}

export const Route = createFileRoute('/pos/_authenticated')({
  beforeLoad: async ({ context }) => {
    let session = context.auth.getSession();

    if (!session || session.actorSource !== ActorSource.POS_STAFF || !session.brandId) {
      throw redirect({
        to: APP_ROUTES.POS.LOGIN,
      });
    }

    if (navigator.onLine) {
      try {
        const { data } = await api.GET(API_ROUTES.AUTH.ME);
        const liveActor = data?.actor;
        if (liveActor) {
          const livePerms = liveActor.permissions as Permission[];
          const isDifferent =
            !haveSamePermissions(session.permissions, livePerms) ||
            session.role !== liveActor.roleName ||
            session.roleId !== liveActor.roleId ||
            session.name !== liveActor.name;
          if (isDifferent) {
            const refreshedSession: AuthSession = {
              ...session,
              name: liveActor.name,
              role: liveActor.roleName,
              roleId: liveActor.roleId,
              permissions: livePerms,
            };
            await authStore.setSession(refreshedSession);
            session = refreshedSession;
          }
        }
      } catch {
        throw redirect({
          to: APP_ROUTES.POS.LOGIN,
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
  readonly onRequestExitTerminal: () => void;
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
              onPress={props.onRequestExitTerminal}>
              <DoorOpen className='size-3.5' />
              <span>Exit Terminal Mode</span>
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </SheetTrigger>
  );
}

function TopBarStaffAvatar(props: {
  readonly staffId: string;
  readonly name: string;
  readonly role: string;
  readonly avatarUrl?: string | null;
  readonly canOpenProfile: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = resolveAssetUrl(props.avatarUrl);
  const initials = (props.name || 'ST').slice(0, 2).toUpperCase();
  const badge = (
    <span
      title={`${props.name} (${props.role})`}
      className='inline-flex items-center gap-2 rounded-full border border-border bg-background/80 p-0.5 pr-0.5 text-xs transition-colors hover:bg-background lg:pr-2.5'>
      {resolvedSrc && !imgFailed ? (
        <img
          key={resolvedSrc}
          src={resolvedSrc}
          alt={props.name}
          onError={() => setImgFailed(true)}
          className='size-6 shrink-0 rounded-full object-cover'
        />
      ) : (
        <span className='flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-[10px] text-primary'>
          {initials}
        </span>
      )}
      <span className='hidden truncate font-medium text-foreground lg:inline'>{props.name}</span>
    </span>
  );

  if (!props.canOpenProfile) return badge;
  return (
    <Link
      to={APP_ROUTES.POS.TEAM.STAFF_DETAIL}
      params={{
        staffId: props.staffId,
      }}
      aria-label={`${props.name} profile`}>
      {badge}
    </Link>
  );
}

function AuthenticatedPosLayout() {
  const { session: routeSession } = Route.useRouteContext();
  const liveSession = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const session = liveSession ?? routeSession;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirmExitTerminal, setConfirmExitTerminal] = useState(false);
  const [isUnpairing, setIsUnpairing] = useState(false);

  const { isOnline, isSyncing, pendingCount, flushPending } = usePosOfflineSync(
    session.activeBranchId,
  );

  const switchBranchMutation = useMutation({
    mutationFn: async (targetBranchId: string) => {
      const { data } = await api.POST(API_ROUTES.AUTH.POS_SWITCH_BRANCH, {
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
        token: res.token,
        actorSource: session.actorSource,
        actorId: session.actorId,
        name: session.name,
        email: session.email,
        phoneNumber: session.phoneNumber,
        currencyCode: session.currencyCode,
        activeSupportTicketId: session.activeSupportTicketId,
        activeSupportBrandId: session.activeSupportBrandId,
        brandId: session.brandId,
        brandHandle: session.brandHandle,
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
      await api.POST(API_ROUTES.AUTH.POS_LOGOUT);
    } catch {
      // Ignore network errors when locking shift offline
    } finally {
      await authStore.clearSession();
      await navigate({
        to: APP_ROUTES.POS.LOGIN,
        replace: true,
      });
    }
  };

  const handleConfirmExitTerminal = async () => {
    setIsUnpairing(true);
    try {
      await api.POST(API_ROUTES.DEVICES.UNPAIR);
    } catch {
      // Clear local terminal state even if offline
    } finally {
      setIsUnpairing(false);
      setConfirmExitTerminal(false);
    }
    await authStore.unlockTerminal();
    await navigate({
      to: APP_ROUTES.POS.LOGIN,
      replace: true,
    });
  };

  const canManageStaff = canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_MANAGE));
  const staffQuery = useBrandStaffQuery(canManageStaff, true);
  const currentStaffMember = (staffQuery.data ?? []).find(
    (m) =>
      m.id === session.actorId ||
      (Boolean(session.email) && m.profile.email?.toLowerCase() === session.email.toLowerCase()) ||
      m.profile.fullName.trim().toLowerCase() === session.name.trim().toLowerCase(),
  );
  const currentStaffAvatar = currentStaffMember?.profile.avatarUrl ?? session.avatarUrl ?? null;
  const visibleNavItems = POS_NAV_ITEMS.filter((item) => canAccessSpec(item.accessSpec));
  const canUnlockDevice = canAccessSpec(AccessSpecs.has(PERMISSIONS.POS_DEVICES_PAIR));

  return (
    <div className='flex min-h-dvh flex-col'>
      <header className='sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border bg-muted/95 px-3 py-2.5 backdrop-blur-md md:px-4'>
        <div className='flex min-w-0 items-center gap-2'>
          <PosMobileLeftDrawer
            session={session}
            navItems={visibleNavItems}
            onSwitchBranch={(id) => switchBranchMutation.mutate(id)}
            onEndShift={() => void handleEndShift()}
            onRequestExitTerminal={() => setConfirmExitTerminal(true)}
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

          <TopBarStaffAvatar
            staffId={currentStaffMember?.id ?? session.actorId}
            name={session.name}
            role={session.role}
            avatarUrl={currentStaffAvatar}
            canOpenProfile={canManageStaff}
          />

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
              onPress={() => setConfirmExitTerminal(true)}>
              <DoorOpen className='size-3' />
              <span className='hidden xl:inline'>Exit Terminal</span>
            </Button>
          )}
        </div>
      </header>

      {confirmExitTerminal && (
        <div className='flex flex-wrap items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs'>
          <span className='font-medium text-destructive'>
            Unpair this device from the branch? Its station number will be released and a manager
            OTP will be required to re-pair.
          </span>
          <div className='flex items-center gap-2'>
            <Button size='xs' variant='outline' onPress={() => setConfirmExitTerminal(false)}>
              Cancel
            </Button>
            <Button
              size='xs'
              variant='destructive'
              isDisabled={isUnpairing}
              onPress={() => void handleConfirmExitTerminal()}>
              {isUnpairing ? 'Unpairing...' : 'Confirm Unpair'}
            </Button>
          </div>
        </div>
      )}

      <main className='flex-1 p-3 sm:p-4'>
        <Outlet />
      </main>
    </div>
  );
}
