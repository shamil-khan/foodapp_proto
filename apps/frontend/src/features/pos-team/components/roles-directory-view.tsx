import { Link } from '@tanstack/react-router';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  useBrandRolesQuery,
  useDeleteStaffRoleMutation,
} from '@/features/pos-team/api/pos-team-api';
import { TeamSettingsShell } from '@/features/pos-team/components/team-settings-shell';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export function RolesDirectoryView() {
  const canManageRoles = canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_ROLES_MANAGE));
  const rolesQuery = useBrandRolesQuery(true);
  const deleteRoleMutation = useDeleteStaffRoleMutation();

  const roles = rolesQuery.data ?? [];

  return (
    <TeamSettingsShell
      activeSection='ROLES'
      title='Roles & Permissions'
      subtitle='Inspect predefined system roles or configure custom roles with 4-tier risk policies.'
      actions={
        canManageRoles ? (
          <Link
            to={APP_ROUTES.POS.TEAM.ROLE_NEW}
            className='inline-flex h-8 items-center gap-1.5 rounded-4xl bg-primary px-3.5 font-medium text-primary-foreground text-xs transition-colors hover:bg-primary/85'>
            <Plus className='size-3.5' />
            <span>New Custom Role</span>
          </Link>
        ) : undefined
      }>
      {deleteRoleMutation.isError && (
        <p className='text-destructive text-xs'>{deleteRoleMutation.error.message}</p>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='text-sm'>Brand Roles ({roles.length})</CardTitle>
        </CardHeader>
        <CardContent className='space-y-2'>
          {roles.map((role) => (
            <div
              key={role.id}
              className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-3 text-xs transition-colors hover:bg-muted/60'>
              <Link
                to={APP_ROUTES.POS.TEAM.ROLE_DETAIL}
                params={{
                  roleId: role.id,
                }}
                className='min-w-0 flex-1 space-y-0.5'>
                <div className='flex items-center gap-2'>
                  <span className='font-semibold'>{role.name}</span>
                  <Badge variant={role.isSystemRole ? 'outline' : 'secondary'}>
                    {role.isSystemRole ? 'System Role' : 'Custom Role'}
                  </Badge>
                </div>
                {role.description && (
                  <p className='truncate text-muted-foreground'>{role.description}</p>
                )}
              </Link>

              <div className='flex shrink-0 items-center gap-2'>
                {canManageRoles && !role.isSystemRole && (
                  <Button
                    size='xs'
                    variant='ghost'
                    aria-label={`Delete ${role.name}`}
                    isDisabled={deleteRoleMutation.isPending}
                    onPress={() => deleteRoleMutation.mutate(role.id)}>
                    <Trash2 className='size-3.5 text-destructive' />
                  </Button>
                )}
                <Link
                  to={APP_ROUTES.POS.TEAM.ROLE_DETAIL}
                  params={{
                    roleId: role.id,
                  }}
                  aria-label={`Open ${role.name}`}
                  className='inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground'>
                  <span>{role.permissions.length} permissions</span>
                  <ChevronRight className='size-4' />
                </Link>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </TeamSettingsShell>
  );
}
