import { createFileRoute, redirect } from '@tanstack/react-router';
import { TerminalsManagementView } from '@/features/pos-team/components/terminals-management-view';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/team/terminals')({
  beforeLoad: () => {
    if (!canAccessSpec(AccessSpecs.has(PERMISSIONS.POS_DEVICES_PAIR))) {
      throw redirect({
        to: APP_ROUTES.POS.TEAM.ROOT,
      });
    }
  },
  component: TeamTerminalsRoute,
});

function TeamTerminalsRoute() {
  const { session } = Route.useRouteContext();
  return (
    <TerminalsManagementView
      brandId={session.brandId ?? ''}
      branchId={session.activeBranchId ?? ''}
    />
  );
}
