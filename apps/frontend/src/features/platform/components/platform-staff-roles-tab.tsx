import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { useState } from 'react';
import {
  assignPlatformStaffUserRole,
  createPlatformStaffRole,
  deletePlatformStaffRole,
  platformAdminQueries,
} from '@/api/modules/platform.api';
import type { Permission } from '@/api/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { platformAdminKeys } from '@/lib/api-routes';

type PlatformPermissionKey = Extract<Permission, `platform:${string}`>;

// Manages dynamic PlatformStaffRole definitions and assigns roles to internal PLATFORM_ADMIN staff
export function PlatformStaffRolesTab() {
  const qc = useQueryClient();
  const [roleName, setRoleName] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<PlatformPermissionKey[]>([
    'platform:brand:read',
    'platform:risk-hold:read',
  ]);

  const rolesQuery = useQuery(platformAdminQueries.roles());
  const staffQuery = useQuery(platformAdminQueries.staff());

  const invalidateRbac = () => {
    void qc.invalidateQueries({
      queryKey: platformAdminKeys.roles(),
    });
    void qc.invalidateQueries({
      queryKey: platformAdminKeys.staff(),
    });
  };

  const createRoleMutation = useMutation({
    mutationFn: () =>
      createPlatformStaffRole({
        name: roleName.trim().toUpperCase(),
        description: roleDesc.trim() || null,
        permissions: selectedPerms,
      }),
    onSuccess: () => {
      setRoleName('');
      setRoleDesc('');
      invalidateRbac();
    },
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (roleId: string) => deletePlatformStaffRole(roleId),
    onSuccess: invalidateRbac,
  });

  const assignMutation = useMutation({
    mutationFn: (params: { readonly userId: string; readonly platformStaffRoleId: string }) =>
      assignPlatformStaffUserRole(params.userId, params.platformStaffRoleId),
    onSuccess: invalidateRbac,
  });

  const roles = rolesQuery.data?.roles ?? [];
  const availablePermissions = (rolesQuery.data?.availablePermissions ??
    []) as readonly PlatformPermissionKey[];
  const staff = staffQuery.data ?? [];
  const errorMsg =
    createRoleMutation.error?.message ??
    deleteRoleMutation.error?.message ??
    assignMutation.error?.message;

  return (
    <div className='space-y-4'>
      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center gap-1.5 text-sm'>
            <UserCheck className='size-4 text-primary' />
            <span>Internal Platform Staff Role Assignments</span>
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-2.5'>
          {staff.map((user) => (
            <div
              key={user.id}
              className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-2.5 text-xs'>
              <div>
                <p className='font-semibold'>
                  {user.name}{' '}
                  <span className='font-normal text-muted-foreground'>({user.email})</span>
                </p>
              </div>
              <div className='flex flex-wrap gap-1'>
                {roles.map((role) => (
                  <Button
                    key={role.id}
                    size='xs'
                    variant={user.platformStaffRoleId === role.id ? 'default' : 'outline'}
                    onPress={() =>
                      assignMutation.mutate({
                        userId: user.id,
                        platformStaffRoleId: role.id,
                      })
                    }
                    isDisabled={assignMutation.isPending}>
                    {role.name}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card size='sm'>
        <CardHeader>
          <CardTitle className='flex items-center gap-1.5 text-sm'>
            <KeyRound className='size-4 text-primary' />
            <span>Create Custom Platform Staff Role</span>
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='grid gap-2 sm:grid-cols-3'>
            <Input
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              placeholder='Role Code (RISK_ANALYST)'
            />
            <Input
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              placeholder='Role description'
            />
            <Button
              size='sm'
              className='gap-1'
              onPress={() => createRoleMutation.mutate()}
              isDisabled={
                roleName.trim().length < 2 ||
                selectedPerms.length === 0 ||
                createRoleMutation.isPending
              }>
              <Plus className='size-3.5' />
              <span>Create Role ({selectedPerms.length} perms)</span>
            </Button>
          </div>

          <div className='flex flex-wrap gap-1.5'>
            {availablePermissions.map((perm) => {
              const active = selectedPerms.includes(perm);
              return (
                <Button
                  key={perm}
                  size='xs'
                  variant={active ? 'default' : 'outline'}
                  onPress={() =>
                    setSelectedPerms((prev) =>
                      active
                        ? prev.filter((p) => p !== perm)
                        : [
                            ...prev,
                            perm,
                          ],
                    )
                  }>
                  {perm}
                </Button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className='grid gap-2.5 sm:grid-cols-2'>
        {roles.map((r) => (
          <div
            key={r.id}
            className='flex items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-3 text-xs'>
            <div className='space-y-0.5'>
              <p className='flex items-center gap-1.5 font-semibold'>
                <ShieldCheck className='size-3.5 text-primary' />
                <span>{r.name}</span>
                {r.isSystemRole && <Badge variant='secondary'>System</Badge>}
              </p>
              <p className='text-[11px] text-muted-foreground'>
                {r.permissions.length} permissions assigned
              </p>
            </div>
            {!r.isSystemRole && (
              <Button
                size='icon-xs'
                variant='ghost'
                aria-label='Delete role'
                onPress={() => deleteRoleMutation.mutate(r.id)}>
                <Trash2 className='size-3.5 text-destructive' />
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
