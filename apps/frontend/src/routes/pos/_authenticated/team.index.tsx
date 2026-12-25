import { createFileRoute, redirect } from '@tanstack/react-router';
import { TeamDirectoryView } from '@/features/pos-team/components/team-directory-view';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/team/')({
  beforeLoad: () => {
    const allowed = canAccessSpec(
      AccessSpecs.anyOf([
        PERMISSIONS.STAFF_MANAGE,
        PERMISSIONS.STAFF_ROLES_MANAGE,
        PERMISSIONS.POS_DEVICES_PAIR,
      ]),
    );
    if (!allowed) {
      throw redirect({
        to: APP_ROUTES.POS.HOME,
      });
    }
    if (!canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_MANAGE))) {
      if (canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_ROLES_MANAGE))) {
        throw redirect({
          to: APP_ROUTES.POS.TEAM.ROLES,
        });
      }
      throw redirect({
        to: APP_ROUTES.POS.TEAM.TERMINALS,
      });
    }
  },
  component: TeamIndexRoute,
});

function TeamIndexRoute() {
  const { session } = Route.useRouteContext();
  return <TeamDirectoryView branchId={session.activeBranchId ?? ''} />;
}
