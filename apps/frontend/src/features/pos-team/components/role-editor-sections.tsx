import { Info, RotateCcw, Save, X } from 'lucide-react';
import type {
  BrandPermission,
  BrandPermissionCatalogEntry,
  Permission,
  StaffRoleItem,
} from '@/api/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import { InlineHighRiskConsentBar } from '@/features/pos-team/components/inline-high-risk-consent-bar';
import type { CapabilityDiffResult } from '@/features/pos-team/domain/permission-policy';

export interface PendingRoleChangeItem {
  readonly id: string;
  readonly label: string;
  readonly tone?: 'allow' | 'deny' | 'neutral';
  readonly onRevert: () => void;
}

export function resolveRoleShellMeta(mode: 'CREATE' | 'EDIT', existingRole?: StaffRoleItem) {
  const isCreate = mode === 'CREATE';
  const isSystem = Boolean(existingRole?.isSystemRole);
  return {
    isSystemRole: isSystem,
    crumbLabel: isCreate ? 'New Custom Role' : (existingRole?.name ?? 'Role'),
    title: isCreate ? 'Create Custom Role' : (existingRole?.name ?? 'Role Matrix'),
    subtitle: isSystem
      ? 'System roles are predefined templates and read-only across all brand locations.'
      : 'Define a reusable branch role and toggle the exact operational, financial, or admin permissions it grants.',
  };
}

export function resolveActorBrandPermissions(
  actorPermissions: readonly Permission[],
  catalog: readonly BrandPermissionCatalogEntry[],
): Set<BrandPermission> {
  return new Set(
    actorPermissions.filter(
      (perm): perm is BrandPermission =>
        perm !== 'brand:ownership:hold' && catalog.some((entry) => entry.key === perm),
    ),
  );
}

export function canSubmitRoleMatrix(params: {
  readonly name: string;
  readonly selectedCount: number;
  readonly diff: CapabilityDiffResult;
  readonly consentAcknowledged: boolean;
  readonly auditReason: string;
}): boolean {
  const hasValidName = params.name.trim().length >= 2;
  const hasPermissions = params.selectedCount >= 1;
  const hasConsent = !params.diff.requiresConsent || params.consentAcknowledged;
  const hasReason = !params.diff.requiresAuditReason || params.auditReason.trim().length >= 3;
  return hasValidName && hasPermissions && hasConsent && hasReason;
}

export function renderRoleIdentityCard(props: {
  readonly name: string;
  readonly onNameChange: (val: string) => void;
  readonly description: string;
  readonly onDescriptionChange: (val: string) => void;
  readonly isReadOnly: boolean;
}) {
  return (
    <CollapsiblePanelCard
      title='Role Identity & Purpose'
      summary={props.name.trim() || 'Configure uppercase role identifier and description'}
      defaultOpen>
      <section className='space-y-4 rounded-2xl border border-border/60 bg-muted/25 p-4'>
        <div className='space-y-1'>
          <h3 className='font-semibold text-foreground text-xs'>Role Name &amp; Description</h3>
          <p className='text-[11px] text-muted-foreground leading-relaxed'>
            Configure how this custom role appears in branch staff assignment cards and audit logs.
          </p>
        </div>

        <div className='max-w-xl space-y-4'>
          <div className='space-y-1.5'>
            <label htmlFor='role-name-input' className='block font-medium text-xs'>
              Role Name
            </label>
            <Input
              id='role-name-input'
              value={props.name}
              disabled={props.isReadOnly}
              onChange={(e) => props.onNameChange(e.target.value)}
              placeholder='e.g. EVENING_FLOOR_LEAD'
              className='font-mono uppercase'
            />
            <p className='text-[11px] text-muted-foreground'>
              Unique uppercase identifier (2–50 characters) shown on staff badges and branch role
              selectors.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label htmlFor='role-desc-input' className='block font-medium text-xs'>
              Description (Optional)
            </label>
            <Input
              id='role-desc-input'
              value={props.description}
              disabled={props.isReadOnly}
              onChange={(e) => props.onDescriptionChange(e.target.value)}
              placeholder='e.g. Handles evening shift orders, floor discounts, and till closing'
            />
            <p className='text-[11px] text-muted-foreground'>
              Short operational summary helping branch managers pick the right role when onboarding
              staff.
            </p>
          </div>
        </div>
      </section>
    </CollapsiblePanelCard>
  );
}

export function renderRoleDelegationNotice() {
  return (
    <div className='flex items-start gap-2.5 rounded-2xl border border-border bg-muted/30 p-4 text-xs'>
      <Info className='mt-0.5 size-4 shrink-0 text-primary' />
      <div className='space-y-1'>
        <p className='font-semibold text-foreground'>Permission Delegation &amp; Risk Guardrails</p>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Toggle permissions below to build this role's baseline access. You can only grant
          permissions held by your own role, and elevated Financial or Security &amp; Admin
          permissions require inline consent.
        </p>
      </div>
    </div>
  );
}

export function renderRoleSaveFooter(props: {
  readonly mode: 'CREATE' | 'EDIT';
  readonly pendingItems: readonly PendingRoleChangeItem[];
  readonly diff: CapabilityDiffResult;
  readonly consentAcknowledged: boolean;
  readonly onConsentChange: (checked: boolean) => void;
  readonly auditReason: string;
  readonly onAuditReasonChange: (reason: string) => void;
  readonly canSave: boolean;
  readonly isPending: boolean;
  readonly onCancel: () => void;
  readonly onSave: () => void;
}) {
  return (
    <div className='space-y-3'>
      <InlineHighRiskConsentBar
        diff={props.diff}
        consentAcknowledged={props.consentAcknowledged}
        onConsentChange={props.onConsentChange}
        auditReason={props.auditReason}
        onAuditReasonChange={props.onAuditReasonChange}
      />

      {props.pendingItems.length > 0 && (
        <div className='space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3.5'>
          <div className='flex flex-wrap items-center gap-1.5'>
            <span className='mr-1 font-semibold text-xs'>
              {props.mode === 'CREATE' ? 'Role Draft Summary:' : 'Pending Role Updates:'}
            </span>
            {props.pendingItems.map((item) => {
              const toneClass =
                item.tone === 'allow'
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                  : item.tone === 'deny'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'border-border text-foreground';
              return (
                <span
                  key={item.id}
                  className={`inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 font-medium text-xs ${toneClass}`}>
                  <span>{item.label}</span>
                  <button
                    type='button'
                    aria-label={`Undo ${item.label}`}
                    onClick={item.onRevert}
                    className='rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'>
                    <X className='size-3' />
                  </button>
                </span>
              );
            })}
          </div>

          <div className='flex items-center justify-end gap-2'>
            <Button size='sm' variant='ghost' isDisabled={props.isPending} onPress={props.onCancel}>
              <RotateCcw className='size-3.5' />
              <span>Cancel</span>
            </Button>
            <Button size='sm' isDisabled={!props.canSave || props.isPending} onPress={props.onSave}>
              <Save className='size-3.5' />
              <span>
                {props.isPending
                  ? 'Saving...'
                  : props.mode === 'CREATE'
                    ? 'Create Custom Role'
                    : 'Save Role Changes'}
              </span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
