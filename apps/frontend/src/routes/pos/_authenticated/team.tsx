import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import type { StaffRoleItem, TenantPermission } from '@/api/models.generated';
import { BranchTerminalsCard } from '@/components/pos/devices/branch-terminals-card';
import { StaffAccessDialog } from '@/components/pos/devices/staff-access-dialog';
import { StaffPinDialog } from '@/components/pos/devices/staff-pin-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

interface TeamStaffRecord {
  id: string;
  name: string;
  username: string | null;
  email: string | null;
  staffCode: string | null;
  hasPinConfigured: boolean;
  roleId: string | null;
  assignments: Array<{
    branchId: string;
    roleId: string;
    isPrimary: boolean;
  }>;
}

export const Route = createFileRoute('/pos/_authenticated/team')({
  beforeLoad: () => {
    if (!authStore.hasAnyPermission('staff:roles:manage', 'staff:manage', 'pos:devices:pair')) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  component: PosTeamPage,
});

function StaffMemberRow(props: {
  readonly staff: TeamStaffRecord;
  readonly branchId: string;
  readonly roles: readonly StaffRoleItem[];
  readonly roleNameById: ReadonlyMap<string, string>;
}) {
  const { staff, branchId, roles, roleNameById } = props;
  const branchAssignment = staff.assignments.find((a) => a.branchId === branchId);
  const resolvedRoleId = branchAssignment?.roleId ?? staff.roleId ?? '';
  const resolvedRoleName = roleNameById.get(resolvedRoleId) ?? 'STAFF';

  return (
    <div className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3 py-2 text-xs'>
      <div className='min-w-0'>
        <p className='truncate font-semibold'>
          {staff.name}{' '}
          {staff.staffCode && (
            <span className='font-mono text-muted-foreground'>#{staff.staffCode}</span>
          )}
        </p>
        <p className='truncate text-muted-foreground'>{staff.username ?? staff.email}</p>
      </div>
      <div className='flex shrink-0 flex-wrap items-center gap-1.5'>
        <Badge variant={staff.hasPinConfigured ? 'default' : 'outline'}>
          {staff.hasPinConfigured ? 'PIN Ready' : 'No PIN'}
        </Badge>
        <Badge variant='secondary'>{resolvedRoleName}</Badge>
        {roles.length > 0 && branchId && (
          <StaffAccessDialog
            staffId={staff.id}
            staffName={staff.name}
            branchId={branchId}
            currentRoleId={resolvedRoleId}
            roles={roles}
          />
        )}
        <StaffPinDialog
          staffId={staff.id}
          staffName={staff.name}
          existingStaffCode={staff.staffCode}
        />
      </div>
    </div>
  );
}

function BrandRolesCard(props: {
  readonly roles: readonly StaffRoleItem[];
  readonly newRoleName: string;
  readonly onNewRoleNameChange: (val: string) => void;
  readonly onCreateRole: () => void;
  readonly isCreatePending: boolean;
}) {
  return (
    <Card size='sm'>
      <CardHeader>
        <CardTitle>Brand Roles ({props.roles.length})</CardTitle>
      </CardHeader>
      <CardContent className='space-y-3'>
        <div className='flex gap-2'>
          <Input
            value={props.newRoleName}
            onChange={(e) => props.onNewRoleNameChange(e.target.value)}
            placeholder='Custom role name (e.g. FLOOR_LEAD)'
            className='max-w-xs'
          />
          <Button
            size='sm'
            onPress={props.onCreateRole}
            isDisabled={!props.newRoleName.trim() || props.isCreatePending}>
            Create Custom Role
          </Button>
        </div>

        <div className='space-y-2'>
          {props.roles.map((role) => (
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
  );
}

function PosTeamPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const branchId = session.activeBranchId ?? '';
  const brandId = session.brandId ?? '';

  const [staffName, setStaffName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('ShiftPass123!');
  const [staffCode, setStaffCode] = useState('');
  const [pin, setPin] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [newRoleName, setNewRoleName] = useState('');

  const canManageRoles = authStore.hasPermission('staff:roles:manage');
  const canManageStaff = authStore.hasPermission('staff:manage');

  const rolesQuery = useQuery({
    queryKey: [
      '/api/pos/roles',
    ],
    enabled: canManageRoles || canManageStaff,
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
      return (data?.staff ?? []) as unknown as TeamStaffRecord[];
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
          staffCode: staffCode.trim() || undefined,
          pin: pin.trim() || undefined,
          branchId,
          roleId,
        },
      });
    },
    onSuccess: () => {
      setStaffName('');
      setUsername('');
      setStaffCode('');
      setPin('');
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

  const roles = rolesQuery.data ?? [];
  const staffList = staffQuery.data ?? [];
  const roleNameById = new Map(
    roles.map((r) => [
      r.id,
      r.name,
    ]),
  );
  const currentStaffRecord = staffList.find((s) => s.id === session.actorId);
  const errorMessage = createStaffMutation.error?.message ?? createRoleMutation.error?.message;

  return (
    <div className='mx-auto max-w-5xl space-y-6'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='font-bold text-xl'>Brand Team, PINs &amp; Terminals</h1>
        <StaffPinDialog
          staffId={session.actorId}
          staffName={`${session.name} (My PIN)`}
          existingStaffCode={currentStaffRecord?.staffCode ?? null}
          triggerLabel='My Keypad PIN'
        />
      </div>

      {errorMessage && <p className='text-destructive text-xs'>{errorMessage}</p>}

      {brandId && branchId && <BranchTerminalsCard brandId={brandId} branchId={branchId} />}

      {canManageStaff && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Staff Members ({staffList.length})</CardTitle>
          </CardHeader>
          <CardContent className='space-y-4'>
            <div className='flex flex-wrap gap-2'>
              <Input
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder='Full name'
                className='max-w-40'
              />
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder='Username'
                className='max-w-36'
              />
              <Input
                type='password'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder='Password'
                className='max-w-36'
              />
              <Input
                inputMode='numeric'
                value={staffCode}
                onChange={(e) => setStaffCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder='Code (e.g. 102)'
                className='w-32'
              />
              <Input
                type='password'
                inputMode='numeric'
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder='PIN (4-6 digits)'
                className='w-32'
              />
              {roles.length > 0 && (
                <select
                  aria-label='Assign Role'
                  value={selectedRoleId || roles[0]?.id || ''}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className='rounded-full border border-input bg-background px-3 py-1 text-xs'>
                  {roles.map((r) => (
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
              {staffList.map((st) => (
                <StaffMemberRow
                  key={st.id}
                  staff={st}
                  branchId={branchId}
                  roles={roles}
                  roleNameById={roleNameById}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {canManageRoles && (
        <BrandRolesCard
          roles={roles}
          newRoleName={newRoleName}
          onNewRoleNameChange={setNewRoleName}
          onCreateRole={() => createRoleMutation.mutate()}
          isCreatePending={createRoleMutation.isPending}
        />
      )}
    </div>
  );
}
