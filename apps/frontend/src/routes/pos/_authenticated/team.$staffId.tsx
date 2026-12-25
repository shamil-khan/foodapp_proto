import { createFileRoute, redirect } from '@tanstack/react-router';
import { StaffEditorView } from '@/features/pos-team/components/staff-editor-view';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/team/$staffId')({
  beforeLoad: () => {
    if (!canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_MANAGE))) {
      throw redirect({
        to: APP_ROUTES.POS.TEAM.ROOT,
      });
    }
  },
  component: TeamEditStaffRoute,
});

function TeamEditStaffRoute() {
  const { staffId } = Route.useParams();
  const { session } = Route.useRouteContext();
  return (
    <StaffEditorView
      mode='EDIT'
      staffId={staffId}
      currentActorId={session.actorId}
      branchId={session.activeBranchId ?? ''}
      actorPermissions={session.permissions}
    />
  );
}
