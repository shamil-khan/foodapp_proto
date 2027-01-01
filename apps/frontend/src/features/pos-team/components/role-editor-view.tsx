import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { BrandPermission, Permission, StaffRoleItem } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import {
  useAssignablePermissionsQuery,
  useBrandRolesQuery,
  useCreateStaffRoleMutation,
  useUpdateStaffRoleMutation,
} from '@/features/pos-team/api/pos-team-api';
import { PermissionCatalogMatrix } from '@/features/pos-team/components/permission-catalog-matrix';
import {
  canSubmitRoleMatrix,
  type PendingRoleChangeItem,
  renderRoleDelegationNotice,
  renderRoleIdentityCard,
  renderRoleSaveFooter,
  resolveActorBrandPermissions,
  resolveRoleShellMeta,
} from '@/features/pos-team/components/role-editor-sections';
import { TeamSettingsShell } from '@/features/pos-team/components/team-settings-shell';
import {
  type CapabilityDiffResult,
  evaluateCapabilityDiff,
} from '@/features/pos-team/domain/permission-policy';
import { APP_ROUTES } from '@/lib/app-routes';

function buildPendingRoleItems(params: {
  readonly existingRole?: StaffRoleItem;
  readonly name: string;
  readonly description: string;
  readonly diff: CapabilityDiffResult;
  readonly onResetName: () => void;
  readonly onResetDesc: () => void;
  readonly onRevertPermission: (perm: BrandPermission, wasOriginallySelected: boolean) => void;
}): PendingRoleChangeItem[] {
  const items: PendingRoleChangeItem[] = [];
  const origName = params.existingRole?.name ?? '';
  const origDesc = params.existingRole?.description ?? '';

  if (params.name.trim().toUpperCase() !== origName.trim().toUpperCase() && params.name.trim()) {
    items.push({
      id: 'role-name',
      label: `Name: ${params.name.trim().toUpperCase()}`,
      tone: 'neutral',
      onRevert: params.onResetName,
    });
  }
  if (params.description.trim() !== origDesc.trim()) {
    items.push({
      id: 'role-desc',
      label: 'Description updated',
      tone: 'neutral',
      onRevert: params.onResetDesc,
    });
  }
  for (const entry of params.diff.addedPermissions) {
    if (entry.key === 'brand:ownership:hold') continue;
    const perm = entry.key as BrandPermission;
    items.push({
      id: `add-${perm}`,
      label: `+ ${entry.label}`,
      tone: 'allow',
      onRevert: () => params.onRevertPermission(perm, false),
    });
  }
  for (const entry of params.diff.removedPermissions) {
    if (entry.key === 'brand:ownership:hold') continue;
    const perm = entry.key as BrandPermission;
    items.push({
      id: `rem-${perm}`,
      label: `- ${entry.label}`,
      tone: 'deny',
      onRevert: () => params.onRevertPermission(perm, true),
    });
  }
  return items;
}

export function RoleEditorView(props: {
  readonly mode: 'CREATE' | 'EDIT';
  readonly roleId?: string;
  readonly actorPermissions: readonly Permission[];
}) {
  const navigate = useNavigate();
  const rolesQuery = useBrandRolesQuery(props.mode === 'EDIT');
  const permsQuery = useAssignablePermissionsQuery(true);
  const existingRole =
    props.mode === 'EDIT' ? (rolesQuery.data ?? []).find((r) => r.id === props.roleId) : undefined;
  const meta = resolveRoleShellMeta(props.mode, existingRole);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState<Set<BrandPermission>>(new Set());
  const [consentAcknowledged, setConsentAcknowledged] = useState(false);
  const [auditReason, setAuditReason] = useState('');
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (existingRole && !initialized) {
      setName(existingRole.name);
      setDescription(existingRole.description ?? '');
      setSelectedPermissions(
        new Set(
          existingRole.permissions.filter(
            (perm): perm is BrandPermission => perm !== 'brand:ownership:hold',
          ),
        ),
      );
      setInitialized(true);
    }
  }, [
    existingRole,
    initialized,
  ]);

  const createMutation = useCreateStaffRoleMutation();
  const updateMutation = useUpdateStaffRoleMutation(props.roleId ?? '');
  const catalog = permsQuery.data?.catalog ?? [];
  const baselinePermissions = new Set(
    (existingRole?.permissions ?? []).filter(
      (perm): perm is BrandPermission => perm !== 'brand:ownership:hold',
    ),
  );
  const diff = evaluateCapabilityDiff({
    baselinePermissions,
    nextPermissions: selectedPermissions,
    catalog,
    riskPolicies: permsQuery.data?.riskPolicies ?? [],
  });

  const actorBrandSet = resolveActorBrandPermissions(props.actorPermissions, catalog);

  const handleTogglePermission = (perm: BrandPermission, enabled: boolean) => {
    const next = new Set(selectedPermissions);
    if (enabled) next.add(perm);
    else next.delete(perm);
    setSelectedPermissions(next);
    setConsentAcknowledged(false);
  };

  const handleCancelAll = () => {
    if (props.mode === 'CREATE') {
      void navigate({
        to: APP_ROUTES.POS.TEAM.ROLES,
      });
      return;
    }
    setName(existingRole?.name ?? '');
    setDescription(existingRole?.description ?? '');
    setSelectedPermissions(new Set(baselinePermissions));
    setConsentAcknowledged(false);
    setAuditReason('');
  };

  const handleSave = () => {
    const permissions = Array.from(selectedPermissions);
    const consentValue = diff.requiresConsent ? consentAcknowledged : undefined;
    const reasonValue = diff.requiresAuditReason ? auditReason.trim() : undefined;

    if (props.mode === 'CREATE') {
      createMutation.mutate(
        {
          name: name.trim().toUpperCase(),
          description: description.trim() || undefined,
          permissions,
          consentAcknowledged: consentValue,
          auditReason: reasonValue,
        },
        {
          onSuccess: () => {
            toast.success('Custom role created.');
            void navigate({
              to: APP_ROUTES.POS.TEAM.ROLES,
            });
          },
        },
      );
      return;
    }
    updateMutation.mutate(
      {
        name: name.trim().toUpperCase(),
        description: description.trim() || null,
        permissions,
        consentAcknowledged: consentValue,
        auditReason: reasonValue,
      },
      {
        onSuccess: () => {
          toast.success('Custom role updated.');
          void navigate({
            to: APP_ROUTES.POS.TEAM.ROLES,
          });
        },
      },
    );
  };

  const pendingItems = buildPendingRoleItems({
    existingRole,
    name,
    description,
    diff,
    onResetName: () => setName(existingRole?.name ?? ''),
    onResetDesc: () => setDescription(existingRole?.description ?? ''),
    onRevertPermission: (perm, wasOriginallySelected) =>
      handleTogglePermission(perm, wasOriginallySelected),
  });

  const canSave = canSubmitRoleMatrix({
    name,
    selectedCount: selectedPermissions.size,
    diff,
    consentAcknowledged,
    auditReason,
  });

  const errorMsg = createMutation.error?.message ?? updateMutation.error?.message;
  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <TeamSettingsShell
      activeSection='ROLES'
      breadcrumbs={[
        {
          label: 'Roles & Permissions',
          to: APP_ROUTES.POS.TEAM.ROLES,
        },
        {
          label: meta.crumbLabel,
        },
      ]}
      title={meta.title}
      subtitle={meta.subtitle}
      actions={
        <>
          {meta.isSystemRole && (
            <Badge variant='outline' className='gap-1'>
              <Lock className='size-3' />
              <span>Read-Only System Role</span>
            </Badge>
          )}
          <Link
            to={APP_ROUTES.POS.TEAM.ROLES}
            className='inline-flex h-8 items-center gap-1.5 rounded-4xl border border-border bg-background px-3 font-medium text-xs transition-colors hover:bg-muted'>
            <ArrowLeft className='size-3.5' />
            <span>Back to Roles</span>
          </Link>
        </>
      }>
      {errorMsg && (
        <p className='rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-destructive text-xs'>
          {errorMsg}
        </p>
      )}

      {renderRoleIdentityCard({
        name,
        onNameChange: setName,
        description,
        onDescriptionChange: setDescription,
        isReadOnly: meta.isSystemRole,
      })}

      {renderRoleDelegationNotice()}

      <PermissionCatalogMatrix
        catalog={catalog}
        actorPermissions={actorBrandSet}
        mode='ROLE_SWITCH'
        selectedPermissions={selectedPermissions}
        onToggleRolePermission={handleTogglePermission}
        isReadOnly={meta.isSystemRole}
      />

      {!meta.isSystemRole &&
        renderRoleSaveFooter({
          mode: props.mode,
          pendingItems,
          diff,
          consentAcknowledged,
          onConsentChange: setConsentAcknowledged,
          auditReason,
          onAuditReasonChange: setAuditReason,
          canSave,
          isPending,
          onCancel: handleCancelAll,
          onSave: handleSave,
        })}
    </TeamSettingsShell>
  );
}
