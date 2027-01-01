import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import type { BrandPermission, BrandStaffItem, Permission } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import {
  useAssignablePermissionsQuery,
  useBrandRolesQuery,
  useBrandStaffQuery,
} from '@/features/pos-team/api/pos-team-api';
import { renderCreateStaffCard } from '@/features/pos-team/components/staff-create-card';
import { renderEditStaffSection } from '@/features/pos-team/components/staff-edit-section';
import { TeamSettingsShell } from '@/features/pos-team/components/team-settings-shell';
import { resolveAssetUrl } from '@/lib/api-client';
import { APP_ROUTES } from '@/lib/app-routes';
import { authStore } from '@/lib/auth-store';

function resolveStaffShellMeta(mode: 'CREATE' | 'EDIT', existingStaff?: BrandStaffItem) {
  const isCreate = mode === 'CREATE';
  return {
    crumbLabel: isCreate ? 'New Staff Member' : (existingStaff?.profile.fullName ?? 'Edit'),
    title: isCreate
      ? 'Add New Staff Member'
      : (existingStaff?.profile.fullName ?? 'Staff Member Access & PIN'),
    subtitle: isCreate
      ? 'Create a brand staff account, assign their branch role, and optionally set an initial POS keypad PIN.'
      : 'Update branch role assignment, direct ALLOW/DENY permission overrides, and keypad PIN.',
  };
}

function buildStaffTitleLeading(staff: BrandStaffItem | undefined, avatarUrl: string) {
  if (!staff) return undefined;
  if (avatarUrl) {
    return (
      <img
        src={resolveAssetUrl(avatarUrl)}
        alt={staff.profile.fullName}
        className='size-11 shrink-0 rounded-full border border-border object-cover shadow-xs'
      />
    );
  }
  const initials = (staff.profile.preferredName || staff.profile.fullName)
    .slice(0, 2)
    .toUpperCase();
  return (
    <div className='flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-muted font-semibold text-muted-foreground text-sm'>
      {initials}
    </div>
  );
}

export function StaffEditorView(props: {
  readonly mode: 'CREATE' | 'EDIT';
  readonly staffId?: string;
  readonly currentActorId?: string;
  readonly branchId: string;
  readonly actorPermissions: readonly Permission[];
}) {
  const rolesQuery = useBrandRolesQuery(true);
  const permsQuery = useAssignablePermissionsQuery(true);
  const staffQuery = useBrandStaffQuery(props.mode === 'EDIT', true);

  const roles = rolesQuery.data ?? [];
  const catalog = permsQuery.data?.catalog ?? [];
  const riskPolicies = permsQuery.data?.riskPolicies ?? [];

  const allStaff = staffQuery.data ?? [];
  const existingStaff =
    props.mode === 'EDIT' ? allStaff.find((s) => s.id === props.staffId) : undefined;
  const meta = resolveStaffShellMeta(props.mode, existingStaff);

  const branchAssignment = existingStaff?.assignments.find((a) => a.branchId === props.branchId);
  const initialRoleId = branchAssignment?.roleId ?? existingStaff?.roleId ?? roles[0]?.id ?? '';
  const initialDirectRules = branchAssignment?.directRules ?? [];
  const actorHasBrandOwnership = props.actorPermissions.includes('brand:ownership:hold');
  const actorBrandSet = new Set(
    props.actorPermissions.filter(
      (p): p is BrandPermission =>
        p !== 'brand:ownership:hold' && catalog.some((entry) => entry.key === p),
    ),
  );

  const [liveAvatarUrl, setLiveAvatarUrl] = useState<string | undefined>(undefined);
  const effectiveAvatarUrl =
    liveAvatarUrl !== undefined ? liveAvatarUrl : (existingStaff?.profile.avatarUrl ?? '');

  const headerActions = (
    <>
      {props.mode === 'EDIT' && (
        <Badge variant='outline' className='font-mono'>
          {existingStaff?.staffCode ? `Staff Code #${existingStaff.staffCode}` : 'No Staff Code'}
        </Badge>
      )}
      <Link
        to={APP_ROUTES.POS.TEAM.ROOT}
        className='inline-flex h-8 items-center gap-1.5 rounded-4xl border border-border bg-background px-3 font-medium text-xs transition-colors hover:bg-muted'>
        <ArrowLeft className='size-3.5' />
        <span>Back to Team</span>
      </Link>
    </>
  );

  return (
    <TeamSettingsShell
      activeSection='STAFF'
      breadcrumbs={[
        {
          label: 'Team & PINs',
          to: APP_ROUTES.POS.TEAM.ROOT,
        },
        {
          label: meta.crumbLabel,
        },
      ]}
      title={meta.title}
      titleLeading={
        props.mode === 'EDIT'
          ? buildStaffTitleLeading(existingStaff, effectiveAvatarUrl)
          : undefined
      }
      subtitle={meta.subtitle}
      actions={headerActions}>
      {props.mode === 'CREATE'
        ? renderCreateStaffCard({
            roles,
            branchId: props.branchId,
            actorHasBrandOwnership,
          })
        : renderEditStaffSection({
            staffId: props.staffId ?? '',
            currentActorId: props.currentActorId,
            actorHasBrandOwnership,
            onAvatarChange: (nextUrl) => {
              setLiveAvatarUrl(nextUrl);
              if (props.currentActorId && props.currentActorId === props.staffId) {
                void authStore.setAvatarUrl(nextUrl || null);
              }
            },
            existingStaff,
            initialRoleId,
            initialStaffCode: existingStaff?.staffCode ?? '',
            initialDirectRules,
            branchId: props.branchId,
            roles,
            catalog,
            riskPolicies,
            actorBrandSet,
          })}
    </TeamSettingsShell>
  );
}
