import { createFileRoute, redirect } from '@tanstack/react-router';
import { RoleEditorView } from '@/features/pos-team/components/role-editor-view';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/team/roles/$roleId')({
  beforeLoad: () => {
    const allowed = canAccessSpec(
      AccessSpecs.anyOf([
        PERMISSIONS.STAFF_ROLES_MANAGE,
        PERMISSIONS.STAFF_MANAGE,
      ]),
    );
    if (!allowed) {
      throw redirect({
        to: APP_ROUTES.POS.TEAM.ROLES,
      });
    }
  },
  component: TeamEditRoleRoute,
});

function TeamEditRoleRoute() {
  const { roleId } = Route.useParams();
  const { session } = Route.useRouteContext();
  return <RoleEditorView mode='EDIT' roleId={roleId} actorPermissions={session.permissions} />;
}
