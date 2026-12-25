import { createFileRoute, redirect } from '@tanstack/react-router';
import { RoleEditorView } from '@/features/pos-team/components/role-editor-view';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/team/roles/new')({
  beforeLoad: () => {
    if (!canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_ROLES_MANAGE))) {
      throw redirect({
        to: APP_ROUTES.POS.TEAM.ROLES,
      });
    }
  },
  component: TeamNewRoleRoute,
});

function TeamNewRoleRoute() {
  const { session } = Route.useRouteContext();
  return <RoleEditorView mode='CREATE' actorPermissions={session.permissions} />;
}
