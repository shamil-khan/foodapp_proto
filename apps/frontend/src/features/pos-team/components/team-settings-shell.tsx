import { Link } from '@tanstack/react-router';
import { ArrowUp, ChevronRight, MonitorSmartphone, Shield, Users } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export type TeamSettingsSection = 'STAFF' | 'ROLES' | 'TERMINALS';

export interface TeamBreadcrumbItem {
  readonly label: string;
  readonly to?:
    | typeof APP_ROUTES.POS.TEAM.ROOT
    | typeof APP_ROUTES.POS.TEAM.ROLES
    | typeof APP_ROUTES.POS.TEAM.TERMINALS;
}

function readScrollOffset(target: EventTarget | null): number {
  const docTop = Math.max(
    window.scrollY,
    document.documentElement.scrollTop,
    document.body.scrollTop,
  );
  const el = target as HTMLElement | null;
  const elTop = el && typeof el.scrollTop === 'number' ? el.scrollTop : 0;
  return Math.max(docTop, elTop);
}

function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = (event: Event) => {
      setVisible(readScrollOffset(event.target) > 120);
    };
    onScroll({
      target: document,
    } as unknown as Event);
    window.addEventListener('scroll', onScroll, {
      passive: true,
      capture: true,
    });
    return () =>
      window.removeEventListener('scroll', onScroll, {
        capture: true,
      });
  }, []);

  if (!visible) return null;

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
    document.documentElement.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
    for (const el of document.querySelectorAll('main, [data-scroll-container]')) {
      if (el.scrollTop > 0)
        el.scrollTo({
          top: 0,
          behavior: 'smooth',
        });
    }
  };

  return (
    <Button
      type='button'
      variant='outline'
      size='icon'
      aria-label='Scroll to top'
      onPress={scrollToTop}
      className='fixed right-6 bottom-6 z-30 bg-background/90 shadow-md backdrop-blur-sm'>
      <ArrowUp className='size-4' />
    </Button>
  );
}

// Borderless Left Settings Rail on desktop + pill navigation and breadcrumbs on tablet/mobile
export function TeamSettingsShell(props: {
  readonly activeSection: TeamSettingsSection;
  readonly breadcrumbs?: readonly TeamBreadcrumbItem[];
  readonly title: string;
  readonly titleLeading?: ReactNode;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}) {
  const canViewStaff = canAccessSpec(
    AccessSpecs.anyOf([
      PERMISSIONS.STAFF_READ,
      PERMISSIONS.STAFF_MANAGE,
      PERMISSIONS.STAFF_ROLES_READ,
      PERMISSIONS.STAFF_ROLES_MANAGE,
    ]),
  );
  const canViewRoles = canAccessSpec(
    AccessSpecs.anyOf([
      PERMISSIONS.STAFF_ROLES_READ,
      PERMISSIONS.STAFF_ROLES_MANAGE,
      PERMISSIONS.STAFF_READ,
      PERMISSIONS.STAFF_MANAGE,
    ]),
  );
  const canViewTerminals = canAccessSpec(
    AccessSpecs.anyOf([
      PERMISSIONS.POS_DEVICES_READ,
      PERMISSIONS.POS_DEVICES_PAIR,
    ]),
  );

  const navItems = [
    {
      key: 'STAFF' as const,
      label: 'Staff & PINs',
      to: APP_ROUTES.POS.TEAM.ROOT,
      icon: Users,
      visible: canViewStaff,
    },
    {
      key: 'ROLES' as const,
      label: 'Roles & Permissions',
      to: APP_ROUTES.POS.TEAM.ROLES,
      icon: Shield,
      visible: canViewRoles,
    },
    {
      key: 'TERMINALS' as const,
      label: 'POS Terminals',
      to: APP_ROUTES.POS.TEAM.TERMINALS,
      icon: MonitorSmartphone,
      visible: canViewTerminals,
    },
  ].filter((item) => item.visible);

  return (
    <div className='mx-auto max-w-6xl space-y-5'>
      {props.breadcrumbs && props.breadcrumbs.length > 0 && (
        <nav aria-label='Breadcrumb' className='flex flex-wrap items-center gap-1.5 text-xs'>
          {props.breadcrumbs.map((crumb, idx) => (
            <span key={crumb.label} className='inline-flex items-center gap-1.5'>
              {idx > 0 && <ChevronRight className='size-3.5 text-muted-foreground' />}
              {crumb.to ? (
                <Link
                  to={crumb.to}
                  className='font-medium text-muted-foreground transition-colors hover:text-foreground'>
                  {crumb.label}
                </Link>
              ) : (
                <span className='font-semibold text-foreground'>{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}

      <div className='grid gap-6 lg:grid-cols-[220px_1fr]'>
        <aside className='space-y-1'>
          <p className='hidden px-3 pb-1.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider lg:block'>
            Team &amp; Hardware
          </p>
          <nav className='flex w-full items-center justify-between gap-2 sm:justify-start lg:flex-col lg:items-stretch lg:gap-1.5'>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = props.activeSection === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  aria-label={item.label}
                  title={item.label}
                  className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl p-2.5 text-xs font-medium transition-colors sm:flex-initial sm:justify-start sm:px-3.5 sm:py-2 lg:gap-2.5 ${
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}>
                  <Icon className='size-4 shrink-0' />
                  <span className='hidden sm:inline'>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <section className='min-w-0 space-y-5'>
          <header className='flex flex-wrap items-start justify-between gap-3'>
            <div className='flex items-center gap-3'>
              {props.titleLeading}
              <div className='space-y-1'>
                <h1 className='font-bold text-xl'>{props.title}</h1>
                {props.subtitle && (
                  <p className='text-muted-foreground text-xs'>{props.subtitle}</p>
                )}
              </div>
            </div>
            {props.actions && (
              <div className='flex flex-wrap items-center gap-2'>{props.actions}</div>
            )}
          </header>

          {props.children}
        </section>
      </div>
      <ScrollToTopButton />
    </div>
  );
}
