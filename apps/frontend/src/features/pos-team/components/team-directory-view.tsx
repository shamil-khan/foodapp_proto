import { Link } from '@tanstack/react-router';
import { ChevronRight, Search, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { BrandStaffItem } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useBrandRolesQuery, useBrandStaffQuery } from '@/features/pos-team/api/pos-team-api';
import { TeamSettingsShell } from '@/features/pos-team/components/team-settings-shell';
import { resolveAssetUrl } from '@/lib/api-client';
import { APP_ROUTES } from '@/lib/app-routes';
import { AccessSpecs, canAccessSpec, PERMISSIONS } from '@/lib/permissions';

export function TeamDirectoryView(props: { readonly branchId: string }) {
  const canManageStaff = canAccessSpec(AccessSpecs.has(PERMISSIONS.STAFF_MANAGE));
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [search, setSearch] = useState('');

  const staffQuery = useBrandStaffQuery(canManageStaff, statusFilter === 'ALL');
  const rolesQuery = useBrandRolesQuery(canManageStaff);

  const staffList = staffQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const roleNameById = new Map<string, string>();
  for (const role of roles) {
    roleNameById.set(role.id, role.name);
  }

  const filteredStaff = staffList.filter((member) => {
    if (statusFilter === 'ACTIVE' && member.isSuspended) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      member.profile.fullName.toLowerCase().includes(q) ||
      (member.profile.preferredName ?? '').toLowerCase().includes(q) ||
      (member.profile.designation ?? '').toLowerCase().includes(q) ||
      (member.username ?? '').toLowerCase().includes(q) ||
      (member.profile.primaryPhone ?? '').toLowerCase().includes(q) ||
      (member.staffCode ?? '').includes(q)
    );
  });

  const resolveRoleLabel = (member: BrandStaffItem): string => {
    const branchAssign = member.assignments.find((a) => a.branchId === props.branchId);
    const roleId = branchAssign?.roleId ?? member.roleId ?? '';
    return roleNameById.get(roleId) ?? 'STAFF';
  };

  return (
    <TeamSettingsShell
      activeSection='STAFF'
      title='Staff & Keypad PINs'
      subtitle='Manage team members, profile contacts, regional ID proofs, branch roles, and register PINs.'
      actions={
        canManageStaff ? (
          <Link
            to={APP_ROUTES.POS.TEAM.STAFF_NEW}
            className='inline-flex h-8 items-center gap-1.5 rounded-4xl bg-primary px-3.5 font-medium text-primary-foreground text-xs transition-colors hover:bg-primary/85'>
            <UserPlus className='size-3.5' />
            <span>Add Staff Member</span>
          </Link>
        ) : undefined
      }>
      {canManageStaff && (
        <Card size='sm'>
          <CardHeader className='space-y-3'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <CardTitle className='text-sm'>
                Brand Team Directory ({filteredStaff.length})
              </CardTitle>
              <div className='flex items-center gap-1 rounded-full bg-muted p-0.5'>
                <Button
                  size='xs'
                  aria-pressed={statusFilter === 'ACTIVE'}
                  variant={statusFilter === 'ACTIVE' ? 'default' : 'ghost'}
                  onPress={() => setStatusFilter('ACTIVE')}>
                  Active Only
                </Button>
                <Button
                  size='xs'
                  aria-pressed={statusFilter === 'ALL'}
                  variant={statusFilter === 'ALL' ? 'default' : 'ghost'}
                  onPress={() => setStatusFilter('ALL')}>
                  Include Suspended
                </Button>
              </div>
            </div>
            {/* Full-width directory search bar for scanning staff by name, designation, username, phone, or code */}
            <div className='relative w-full'>
              <Search className='pointer-events-none absolute top-2.5 left-3.5 size-3.5 text-muted-foreground' />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder='Filter by name, designation, username, phone, or code...'
                className='w-full pl-9 text-xs'
              />
            </div>
          </CardHeader>
          <CardContent className='space-y-2'>
            {filteredStaff.map((member) => {
              const displayName = member.profile.preferredName
                ? `${member.profile.preferredName} (${member.profile.fullName})`
                : member.profile.fullName;
              const activeIdsCount = member.idProofs.filter(
                (p) => Boolean(p.name) || Boolean(p.value),
              ).length;

              return (
                <Link
                  key={member.id}
                  to={APP_ROUTES.POS.TEAM.STAFF_DETAIL}
                  params={{
                    staffId: member.id,
                  }}
                  className='flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border px-3.5 py-3 text-xs transition-colors hover:bg-muted/60'>
                  <div className='flex min-w-0 items-center gap-3'>
                    {member.profile.avatarUrl ? (
                      <img
                        src={resolveAssetUrl(member.profile.avatarUrl)}
                        alt={member.profile.fullName}
                        className='size-9 shrink-0 rounded-full border border-border object-cover'
                      />
                    ) : (
                      <div className='flex size-9 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-muted-foreground text-xs'>
                        {(member.profile.preferredName || member.profile.fullName)
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                    )}
                    <div className='min-w-0 space-y-0.5'>
                      <p className='truncate font-semibold'>
                        {displayName}{' '}
                        {member.staffCode && (
                          <span className='font-mono text-muted-foreground'>
                            #{member.staffCode}
                          </span>
                        )}
                      </p>
                      <p className='truncate text-muted-foreground'>
                        {[
                          member.profile.designation,
                          member.username ?? member.profile.email ?? 'No login handle',
                          member.profile.primaryPhone,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </p>
                    </div>
                  </div>

                  <div className='flex shrink-0 items-center gap-2'>
                    {activeIdsCount > 0 && <Badge variant='outline'>{activeIdsCount} IDs</Badge>}
                    <Badge variant={member.hasPinConfigured ? 'default' : 'outline'}>
                      {member.hasPinConfigured ? 'PIN Ready' : 'No PIN'}
                    </Badge>
                    {member.isSuspended && <Badge variant='destructive'>Suspended</Badge>}
                    {member.isOwner && (
                      <Badge
                        variant='outline'
                        className='border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'>
                        Owner
                      </Badge>
                    )}
                    <Badge variant='secondary'>{resolveRoleLabel(member)}</Badge>
                    <ChevronRight className='size-4 text-muted-foreground' />
                  </div>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      )}
    </TeamSettingsShell>
  );
}
