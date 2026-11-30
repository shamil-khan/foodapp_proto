import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import type { TenantPermission } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

export const Route = createFileRoute('/pos/_authenticated/team')({
  beforeLoad: () => {
    if (!authStore.hasAnyPermission('staff:roles:manage', 'staff:manage')) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  component: PosTeamPage,
});

function PosTeamPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const branchId = session.activeBranchId ?? '';

  const [staffName, setStaffName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('ShiftPass123!');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [newRoleName, setNewRoleName] = useState('');

  const canManageRoles = authStore.hasPermission('staff:roles:manage');
  const canManageStaff = authStore.hasPermission('staff:manage');

  const rolesQuery = useQuery({
    queryKey: [
      '/api/pos/roles',
    ],
    enabled: canManageRoles,
    queryFn: async () => {
      const { data } = await api.GET('/api/pos/roles');
      return data?.roles ?? [];
    },
  });

  const staffQuery = useQuery({
    queryKey: [
      '/api/pos/staff',
    ],
    enabled: canManageStaff,
    queryFn: async () => {
      const { data } = await api.GET('/api/pos/staff');
      return (data?.staff ?? []) as Array<{
        id: string;
        name: string;
        username: string | null;
        email: string | null;
        role: string;
      }>;
    },
  });

  const createStaffMutation = useMutation({
    mutationFn: async () => {
      const roleId = selectedRoleId || rolesQuery.data?.[0]?.id || '';
      await api.POST('/api/pos/staff', {
        body: {
          name: staffName.trim(),
          username: username.trim().toLowerCase(),
          password,
          branchId,
          roleId,
        },
      });
    },
    onSuccess: () => {
      setStaffName('');
      setUsername('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/staff',
        ],
      });
    },
  });

  const createRoleMutation = useMutation({
    mutationFn: async () => {
      const granted: TenantPermission[] = [
        'orders:read',
        'orders:place',
      ];
      await api.POST('/api/pos/roles', {
        body: {
          name: newRoleName.trim().toUpperCase(),
          permissions: granted,
        },
      });
    },
    onSuccess: () => {
      setNewRoleName('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/roles',
        ],
      });
    },
  });
  return (
    <div className='mx-auto max-w-5xl space-y-6'>
      <h1 className='text-xl font-bold'>Brand Team & PBAC Roles</h1>

      {(createStaffMutation.isError || createRoleMutation.isError) && (
        <p className='text-xs text-destructive'>
          {createStaffMutation.error?.message ?? createRoleMutation.error?.message}
        </p>
      )}

      {canManageStaff && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Staff Members ({staffQuery.data?.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='flex flex-wrap gap-2'>
              <Input
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder='Full name'
                className='max-w-44'
              />
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder='Username (e.g. alex_pos)'
                className='max-w-44'
              />
              <Input
                type='password'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder='Password'
                className='max-w-40'
              />
              {(rolesQuery.data?.length ?? 0) > 0 && (
                <select
                  aria-label='Assign Role'
                  value={selectedRoleId || rolesQuery.data?.[0]?.id || ''}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className='rounded-full border border-input bg-background px-3 py-1 text-xs'>
                  {rolesQuery.data?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
              <Button
                size='sm'
                onPress={() => createStaffMutation.mutate()}
                isDisabled={!staffName.trim() || !username.trim() || createStaffMutation.isPending}>
                Add Staff
              </Button>
            </div>

            <div className='grid gap-2 sm:grid-cols-2'>
              {(staffQuery.data ?? []).map((st) => (
                <div
                  key={st.id}
                  className='flex items-center justify-between rounded-2xl border border-border px-3 py-2 text-xs'>
                  <div>
                    <p className='font-semibold'>{st.name}</p>
                    <p className='text-muted-foreground'>{st.username ?? st.email}</p>
                  </div>
                  <Badge variant='secondary'>{st.role}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {canManageRoles && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Brand Roles ({rolesQuery.data?.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent className='space-y-3'>
            <div className='flex gap-2'>
              <Input
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder='Custom role name (e.g. FLOOR_LEAD)'
                className='max-w-xs'
              />
              <Button
                size='sm'
                onPress={() => createRoleMutation.mutate()}
                isDisabled={!newRoleName.trim() || createRoleMutation.isPending}>
                Create Custom Role
              </Button>
            </div>

            <div className='space-y-2'>
              {(rolesQuery.data ?? []).map((role) => (
                <div
                  key={role.id}
                  className='flex items-center justify-between rounded-2xl bg-muted px-3 py-2 text-xs'>
                  <span className='font-semibold'>{role.name}</span>
                  <div className='flex items-center gap-2'>
                    <span>{role.permissions.length} rights</span>
                    <Badge variant={role.isSystemRole ? 'outline' : 'secondary'}>
                      {role.isSystemRole ? 'System' : 'Custom'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
