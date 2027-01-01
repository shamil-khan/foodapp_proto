import { Check, Info, Lock, RotateCcw, Save, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { BrandPermission, BrandPermissionCatalogEntry, StaffRoleItem } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import { InlineHighRiskConsentBar } from '@/features/pos-team/components/inline-high-risk-consent-bar';
import { PermissionCatalogMatrix } from '@/features/pos-team/components/permission-catalog-matrix';
import {
  computeEffectivePermissions,
  type DirectOverrideState,
  type evaluateCapabilityDiff,
  isBrandAdminRole,
  isProtectedOwnerRole,
  resolveRoleSeverityPresentation,
  sortRolesByAuthority,
} from '@/features/pos-team/domain/permission-policy';

interface ChangedOverrideItem {
  readonly perm: BrandPermission;
  readonly label: string;
  readonly nextState: DirectOverrideState;
}

function countOverrideEffects(overrides: ReadonlyMap<BrandPermission, DirectOverrideState>): {
  readonly allowCount: number;
  readonly denyCount: number;
} {
  let allowCount = 0;
  let denyCount = 0;
  for (const effect of overrides.values()) {
    if (effect === 'ALLOW') allowCount += 1;
    if (effect === 'DENY') denyCount += 1;
  }
  return {
    allowCount,
    denyCount,
  };
}

function computeChangedOverrides(params: {
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly savedOverrides: ReadonlyMap<BrandPermission, DirectOverrideState>;
  readonly currentOverrides: ReadonlyMap<BrandPermission, DirectOverrideState>;
}): ChangedOverrideItem[] {
  const labelByKey = new Map(
    params.catalog.map((c) => [
      c.key,
      c.label,
    ]),
  );
  const allKeys = new Set<BrandPermission>([
    ...params.savedOverrides.keys(),
    ...params.currentOverrides.keys(),
  ]);
  const changed: ChangedOverrideItem[] = [];
  for (const perm of allKeys) {
    const prev = params.savedOverrides.get(perm) ?? 'INHERIT';
    const next = params.currentOverrides.get(perm) ?? 'INHERIT';
    if (prev !== next) {
      changed.push({
        perm,
        label: labelByKey.get(perm) ?? perm,
        nextState: next,
      });
    }
  }
  return changed;
}

function RiskTierGuideBlock() {
  const tiers: readonly {
    readonly badge: string;
    readonly variant: 'destructive' | 'default' | 'secondary' | 'outline';
    readonly title: string;
    readonly detail: string;
  }[] = [
    {
      badge: 'Administrative & Security',
      variant: 'destructive',
      title: 'Administrative & Security Controls',
      detail:
        'Critical controls over roles, staff permissions, and terminal pairing. Misuse can escalate privileges or expose branch registers; requires explicit manager confirmation and an audit reason.',
    },
    {
      badge: 'Financial Impact',
      variant: 'default',
      title: 'Financial & Revenue Impact',
      detail:
        'Direct control over refunds, voids, cash drawer settlement, and ledger reports. Critical to prevent shrinkage and revenue loss; requires explicit manager confirmation before granting.',
    },
    {
      badge: 'Operational Controls',
      variant: 'secondary',
      title: 'Operational Controls',
      detail:
        'Sensitive operational actions such as applying floor discounts or branch/menu controls. Bounded by brand policy caps and logged for shift-end reconciliation.',
    },
    {
      badge: 'Standard',
      variant: 'outline',
      title: 'Standard Floor Operations',
      detail:
        'Routine day-to-day counter and kitchen tasks (viewing orders, placing items, kitchen status) with no direct cash-loss or privilege-escalation risk.',
    },
  ];

  return (
    <div className='space-y-3 rounded-2xl border border-border bg-muted/30 p-4 text-xs'>
      <div className='flex items-start gap-2.5'>
        <Info className='mt-0.5 size-4 shrink-0 text-primary' />
        <div className='space-y-1'>
          <p className='font-semibold text-foreground'>Capability Risk Tiers &amp; Guardrails</p>
          <p className='text-[11px] text-muted-foreground leading-relaxed'>
            Effective access equals <strong>Base Role Permissions</strong> plus{' '}
            <strong className='text-sky-700 dark:text-sky-300'>Custom Allow</strong> minus{' '}
            <strong className='text-rose-700 dark:text-rose-300'>Custom Deny</strong> (Deny always
            wins, and you can only delegate permissions held by your own role).
          </p>
        </div>
      </div>

      <div className='grid gap-2.5 sm:grid-cols-2'>
        {tiers.map((tier) => (
          <div
            key={tier.badge}
            className='space-y-1 rounded-xl border border-border/70 bg-background p-3'>
            <div className='flex items-center justify-between gap-2'>
              <span className='font-semibold text-xs'>{tier.title}</span>
              <Badge variant={tier.variant}>{tier.badge}</Badge>
            </div>
            <p className='text-[11px] text-muted-foreground leading-relaxed'>{tier.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActiveAndDeniedSummary(props: {
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly effectiveSet: ReadonlySet<BrandPermission>;
  readonly overrides: ReadonlyMap<BrandPermission, DirectOverrideState>;
}) {
  const allowedEntries = props.catalog.filter(
    (c) => c.key !== 'brand:ownership:hold' && props.effectiveSet.has(c.key as BrandPermission),
  );
  const explicitDeniedEntries = props.catalog.filter(
    (c) => c.key !== 'brand:ownership:hold' && props.overrides.get(c.key as BrandPermission) === 'DENY',
  );

  return (
    <div className='grid gap-3 md:grid-cols-2'>
      <div className='space-y-2 rounded-2xl border border-border/60 bg-muted/25 p-3.5'>
        <div className='flex items-center gap-1.5 font-semibold text-xs'>
          <ShieldCheck className='size-4 text-sky-600 dark:text-sky-400' />
          <span>Effective Allowed ({allowedEntries.length})</span>
        </div>
        <p className='text-[11px] text-muted-foreground'>
          Capabilities active via the assigned branch role or sky-badged custom Allow grants.
        </p>
        <div className='flex flex-wrap gap-1.5 pt-1'>
          {allowedEntries.length === 0 ? (
            <span className='text-[11px] text-muted-foreground'>No active capabilities</span>
          ) : (
            allowedEntries.map((entry) => {
              const isCustomAllow =
                entry.key !== 'brand:ownership:hold' &&
                props.overrides.get(entry.key as BrandPermission) === 'ALLOW';
              return (
                <Badge
                  key={entry.key}
                  variant='outline'
                  className={
                    isCustomAllow
                      ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : undefined
                  }>
                  {isCustomAllow ? `+${entry.label}` : entry.label}
                </Badge>
              );
            })
          )}
        </div>
      </div>

      <div className='space-y-2 rounded-2xl border border-border/60 bg-muted/25 p-3.5'>
        <div className='flex items-center gap-1.5 font-semibold text-xs'>
          <ShieldAlert className='size-4 text-rose-600 dark:text-rose-400' />
          <span>Explicitly Denied ({explicitDeniedEntries.length})</span>
        </div>
        <p className='text-[11px] text-muted-foreground'>
          Capabilities specifically blocked by a rose-badged Deny override even if included in the
          base role.
        </p>
        <div className='flex flex-wrap gap-1.5 pt-1'>
          {explicitDeniedEntries.length === 0 ? (
            <span className='text-[11px] text-muted-foreground'>
              No custom Deny overrides active
            </span>
          ) : (
            explicitDeniedEntries.map((entry) => (
              <Badge
                key={entry.key}
                variant='outline'
                className='border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'>
                -{entry.label}
              </Badge>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function RoleTemplateSelector(props: {
  readonly roles: readonly StaffRoleItem[];
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly selectedRoleId: string;
  readonly actorHasBrandOwnership: boolean;
  readonly onSelectRole: (id: string) => void;
}) {
  return (
    <div className='space-y-2.5'>
      <div className='space-y-0.5'>
        <p className='font-semibold text-foreground text-xs'>Base Branch Operational Role</p>
        <p className='text-[11px] text-muted-foreground'>
          Choose the starting operational role for this branch. Brand Ownership (BRAND_OWNER) is a
          single protected principal; Brand Admin requires Brand Owner approval.
        </p>
      </div>

      <div className='grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3'>
        {sortRolesByAuthority(
          props.roles.filter(
            (r) =>
              !isProtectedOwnerRole(r.name) &&
              (props.actorHasBrandOwnership || !isBrandAdminRole(r.name)),
          ),
          props.catalog,
        ).map((r) => {
          const isSelected = props.selectedRoleId === r.id;
          const severity = resolveRoleSeverityPresentation(r, props.catalog);
          return (
            <button
              key={r.id}
              type='button'
              aria-pressed={isSelected}
              onClick={() => props.onSelectRole(r.id)}
              className={`flex flex-col items-start gap-2 rounded-2xl border bg-background p-3.5 text-left transition-colors ${
                isSelected
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                  : `${severity.unselectedBorderClass} hover:bg-muted/60`
              }`}>
              <div className='flex w-full items-center justify-between gap-2'>
                <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
                  <span className='truncate font-semibold text-xs'>{r.name}</span>
                  <Badge variant={severity.badgeVariant}>{severity.tierLabel}</Badge>
                  {!r.isSystemRole && (
                    <Badge
                      variant='outline'
                      className='border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'>
                      Custom
                    </Badge>
                  )}
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <Badge variant='outline' className='font-mono'>
                    {r.permissions.length} {r.permissions.length === 1 ? 'perm' : 'perms'}
                  </Badge>
                  {isSelected && <Check className='size-3.5 shrink-0 text-primary' />}
                </div>
              </div>
              <p className='line-clamp-2 text-[11px] text-muted-foreground leading-relaxed'>
                {r.description ||
                  'Custom brand role template with pre-selected branch capabilities.'}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PendingAccessUpdatesBar(props: {
  readonly roleChanged: boolean;
  readonly savedRoleName: string;
  readonly selectedRoleName: string;
  readonly changedOverrides: readonly ChangedOverrideItem[];
  readonly onRevertRole: () => void;
  readonly onRevertOverride: (perm: BrandPermission) => void;
  readonly onCancelAll: () => void;
  readonly canSave: boolean;
  readonly isPending: boolean;
  readonly onSave: () => void;
}) {
  return (
    <div className='space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3.5'>
      <div className='flex flex-wrap items-center gap-1.5'>
        <span className='mr-1 font-semibold text-xs'>Pending Updates:</span>
        {props.roleChanged && (
          <span className='inline-flex items-center gap-1 rounded-full border border-primary/40 bg-background px-2.5 py-0.5 font-medium text-xs'>
            <span>
              Role: {props.savedRoleName} → {props.selectedRoleName}
            </span>
            <button
              type='button'
              aria-label='Undo role change'
              onClick={props.onRevertRole}
              className='rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'>
              <X className='size-3' />
            </button>
          </span>
        )}
        {props.changedOverrides.map((item) => {
          const toneClass =
            item.nextState === 'ALLOW'
              ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
              : item.nextState === 'DENY'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                : 'border-border text-foreground';
          const prefix =
            item.nextState === 'ALLOW'
              ? '+ Allow: '
              : item.nextState === 'DENY'
                ? '- Deny: '
                : 'Reset: ';
          return (
            <span
              key={item.perm}
              className={`inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 font-medium text-xs ${toneClass}`}>
              <span>
                {prefix}
                {item.label}
              </span>
              <button
                type='button'
                aria-label={`Undo change to ${item.label}`}
                onClick={() => props.onRevertOverride(item.perm)}
                className='rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'>
                <X className='size-3' />
              </button>
            </span>
          );
        })}
      </div>

      <div className='flex items-center justify-end gap-2'>
        <Button size='sm' variant='ghost' isDisabled={props.isPending} onPress={props.onCancelAll}>
          <RotateCcw className='size-3.5' />
          <span>Cancel</span>
        </Button>
        <Button size='sm' isDisabled={!props.canSave || props.isPending} onPress={props.onSave}>
          <Save className='size-3.5' />
          <span>{props.isPending ? 'Saving...' : 'Save Role & Permission Overrides'}</span>
        </Button>
      </div>
    </div>
  );
}

function resolveAccessCardSummary(isAccessLocked: boolean, isSelf: boolean): string {
  if (!isAccessLocked) return 'Controls branch role permissions and custom grants or blocks.';
  return isSelf
    ? 'Locked — You cannot modify your own role or permission overrides.'
    : 'Locked — Brand Owner role and permissions are protected from modification.';
}

function AccessHeaderBadges(props: {
  readonly roleName: string;
  readonly allowCount: number;
  readonly denyCount: number;
  readonly isAccessLocked: boolean;
  readonly isSelf: boolean;
}) {
  return (
    <div className='flex flex-nowrap items-center gap-1.5 whitespace-nowrap'>
      <Badge variant='secondary'>{props.roleName}</Badge>
      {props.allowCount > 0 && (
        <Badge
          variant='outline'
          className='border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'>
          +{props.allowCount} Allow
        </Badge>
      )}
      {props.denyCount > 0 && (
        <Badge
          variant='outline'
          className='border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'>
          -{props.denyCount} Deny
        </Badge>
      )}
      {props.isAccessLocked && (
        <Badge
          variant='outline'
          className='gap-1 border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'>
          <Lock className='size-3 shrink-0' />
          <span>{props.isSelf ? 'Self-Edit Locked' : 'Owner Protected'}</span>
        </Badge>
      )}
    </div>
  );
}

export function StaffBranchAccessCard(props: {
  readonly isAccessLocked: boolean;
  readonly isSelf: boolean;
  readonly actorHasBrandOwnership: boolean;
  readonly initialOpen?: boolean;
  readonly roles: readonly StaffRoleItem[];
  readonly roleId: string;
  readonly onSelectRole: (id: string) => void;
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly actorBrandSet: ReadonlySet<BrandPermission>;
  readonly overrides: ReadonlyMap<BrandPermission, DirectOverrideState>;
  readonly onChangeOverride: (perm: BrandPermission, next: DirectOverrideState) => void;
  readonly diff: ReturnType<typeof evaluateCapabilityDiff>;
  readonly consentAcknowledged: boolean;
  readonly onConsentChange: (checked: boolean) => void;
  readonly auditReason: string;
  readonly onAuditReasonChange: (reason: string) => void;
  readonly savedRoleId: string;
  readonly savedOverrides: ReadonlyMap<BrandPermission, DirectOverrideState>;
  readonly onRevertRole: () => void;
  readonly onRevertOverride: (perm: BrandPermission) => void;
  readonly onCancelAll: () => void;
  readonly hasChanges: boolean;
  readonly canSave: boolean;
  readonly isPending: boolean;
  readonly onSave: () => void;
}) {
  const selectedRole = props.roles.find((r) => r.id === props.roleId);
  const savedRole = props.roles.find((r) => r.id === props.savedRoleId);
  const changedOverrides = computeChangedOverrides({
    catalog: props.catalog,
    savedOverrides: props.savedOverrides,
    currentOverrides: props.overrides,
  });
  const effectiveSet = computeEffectivePermissions({
    rolePermissions: (selectedRole?.permissions ?? []).filter(
      (p): p is BrandPermission => p !== 'brand:ownership:hold',
    ),
    overrides: props.overrides,
  });
  const { allowCount, denyCount } = countOverrideEffects(props.overrides);

  return (
    <CollapsiblePanelCard
      title='Branch Role & Rights Overrides'
      summary={resolveAccessCardSummary(props.isAccessLocked, props.isSelf)}
      defaultOpen={props.isAccessLocked || Boolean(props.initialOpen)}
      headerAction={
        <AccessHeaderBadges
          roleName={selectedRole?.name ?? 'STAFF'}
          allowCount={allowCount}
          denyCount={denyCount}
          isAccessLocked={props.isAccessLocked}
          isSelf={props.isSelf}
        />
      }>
      {/* Prominent amber governance notice inside Branch Role & Rights Overrides when self-editing or Owner-protected */}
      {props.isAccessLocked && (
        <div
          role='alert'
          className='flex items-start gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 text-xs shadow-xs'>
          <div className='flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300'>
            <Lock className='size-4' />
          </div>
          <div className='space-y-1'>
            <p className='font-semibold text-amber-900 text-sm dark:text-amber-200'>
              {props.isSelf
                ? 'You cannot modify your own role or permission overrides.'
                : 'Brand Owner role and permissions are protected from modification.'}
            </p>
            <p className='text-foreground/85 leading-relaxed'>
              {props.isSelf
                ? 'Self-service role changes and direct permission overrides are blocked to prevent accidental lockouts or privilege escalation. Ask another authorized Owner or Manager to update your access.'
                : 'Brand Ownership is a protected legal and billing principal; routine role edits and direct permission overrides are disabled.'}
            </p>
          </div>
        </div>
      )}

      <RiskTierGuideBlock />

      <ActiveAndDeniedSummary
        catalog={props.catalog}
        effectiveSet={effectiveSet}
        overrides={props.overrides}
      />

      {!props.isAccessLocked && (
        <>
          <RoleTemplateSelector
            roles={props.roles}
            catalog={props.catalog}
            selectedRoleId={props.roleId}
            actorHasBrandOwnership={props.actorHasBrandOwnership}
            onSelectRole={props.onSelectRole}
          />

          <PermissionCatalogMatrix
            catalog={props.catalog}
            actorPermissions={props.actorBrandSet}
            mode='STAFF_OVERRIDE'
            roleBasePermissions={
              new Set<BrandPermission>(
                (selectedRole?.permissions ?? []).filter(
                  (p): p is BrandPermission => p !== 'brand:ownership:hold',
                ),
              )
            }
            overrides={props.overrides}
            onChangeOverride={props.onChangeOverride}
          />

          <InlineHighRiskConsentBar
            diff={props.diff}
            roleChanged={props.roleId !== props.savedRoleId}
            consentAcknowledged={props.consentAcknowledged}
            onConsentChange={props.onConsentChange}
            auditReason={props.auditReason}
            onAuditReasonChange={props.onAuditReasonChange}
          />

          {props.hasChanges && (
            <PendingAccessUpdatesBar
              roleChanged={props.roleId !== props.savedRoleId}
              savedRoleName={savedRole?.name ?? 'Previous'}
              selectedRoleName={selectedRole?.name ?? 'Selected'}
              changedOverrides={changedOverrides}
              onRevertRole={props.onRevertRole}
              onRevertOverride={props.onRevertOverride}
              onCancelAll={props.onCancelAll}
              canSave={props.canSave}
              isPending={props.isPending}
              onSave={props.onSave}
            />
          )}
        </>
      )}
    </CollapsiblePanelCard>
  );
}
