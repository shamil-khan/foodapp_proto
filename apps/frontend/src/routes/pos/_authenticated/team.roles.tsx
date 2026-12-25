import { createFileRoute, Outlet, redirect, useMatchRoute } from '@tanstack/react-router';
import { RolesDirectoryView } from '@/features/pos-team/components/roles-directory-view';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/team/roles')({
  beforeLoad: () => {
    const allowed = canAccessSpec(
      AccessSpecs.anyOf([
        PERMISSIONS.STAFF_ROLES_MANAGE,
        PERMISSIONS.STAFF_MANAGE,
      ]),
    );
    if (!allowed) {
      throw redirect({
        to: APP_ROUTES.POS.TEAM.ROOT,
      });
    }
  },
  component: TeamRolesLayoutRoute,
});

function TeamRolesLayoutRoute() {
  const matchRoute = useMatchRoute();
  const isChildRoute = Boolean(
    matchRoute({
      to: APP_ROUTES.POS.TEAM.ROLE_NEW,
    }) ||
      matchRoute({
        to: APP_ROUTES.POS.TEAM.ROLE_DETAIL,
      }),
  );

  if (isChildRoute) {
    return <Outlet />;
  }

  return <RolesDirectoryView />;
}
