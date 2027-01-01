import type { BrandPermission, BrandPermissionCatalogEntry } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import {
  BRAND_PERMISSION_GUIDANCE,
  type DirectOverrideState,
  type GuidanceSpan,
  groupPermissionCatalog,
} from '@/features/pos-team/domain/permission-policy';

function resolveRiskBadgeVariant(
  riskLevel: string,
): 'outline' | 'secondary' | 'default' | 'destructive' {
  if (riskLevel === 'ADMINISTRATIVE') return 'destructive';
  if (riskLevel === 'FINANCIAL') return 'default';
  if (riskLevel === 'OPERATIONAL') return 'secondary';
  return 'outline';
}

function RichGuidanceText(props: { readonly spans: readonly GuidanceSpan[] }) {
  return (
    <>
      {props.spans.map((span, idx) => {
        const key = `${span.tone ?? 'plain'}-${idx}-${span.text.slice(0, 12)}`;
        if (span.tone === 'bold') {
          return (
            <strong key={key} className='font-semibold text-foreground'>
              {span.text}
            </strong>
          );
        }
        if (span.tone === 'italic') {
          return (
            <em key={key} className='italic text-foreground/85'>
              {span.text}
            </em>
          );
        }
        if (span.tone === 'green') {
          return (
            <span key={key} className='font-semibold text-sky-700 dark:text-sky-300'>
              {span.text}
            </span>
          );
        }
        if (span.tone === 'red') {
          return (
            <span key={key} className='font-semibold text-rose-700 dark:text-rose-300'>
              {span.text}
            </span>
          );
        }
        return <span key={key}>{span.text}</span>;
      })}
    </>
  );
}

function OverrideTriStateControl(props: {
  readonly state: DirectOverrideState;
  readonly isInherited: boolean;
  readonly isDisabled: boolean;
  readonly onChange: (next: DirectOverrideState) => void;
}) {
  const options: readonly {
    readonly value: DirectOverrideState;
    readonly label: string;
  }[] = [
    {
      value: 'INHERIT',
      label: props.isInherited ? 'Role (On)' : 'Role (Off)',
    },
    {
      value: 'ALLOW',
      label: 'Allow',
    },
    {
      value: 'DENY',
      label: 'Deny',
    },
  ];

  return (
    <div className='flex shrink-0 items-center gap-1 rounded-full bg-muted p-0.5'>
      {options.map((opt) => {
        const active = props.state === opt.value;
        const variant = !active
          ? 'ghost'
          : opt.value === 'DENY'
            ? 'destructive'
            : opt.value === 'ALLOW'
              ? 'default'
              : 'secondary';
        return (
          <Button
            key={opt.value}
            size='xs'
            variant={variant}
            isDisabled={props.isDisabled}
            onPress={() => props.onChange(opt.value)}>
            {opt.label}
          </Button>
        );
      })}
    </div>
  );
}

function PermissionCatalogItemCard(props: {
  readonly item: BrandPermissionCatalogEntry;
  readonly actorPermissions: ReadonlySet<BrandPermission>;
  readonly mode: 'ROLE_SWITCH' | 'STAFF_OVERRIDE';
  readonly selectedPermissions?: ReadonlySet<BrandPermission>;
  readonly onToggleRolePermission?: (perm: BrandPermission, enabled: boolean) => void;
  readonly roleBasePermissions?: ReadonlySet<BrandPermission>;
  readonly overrides?: ReadonlyMap<BrandPermission, DirectOverrideState>;
  readonly onChangeOverride?: (perm: BrandPermission, next: DirectOverrideState) => void;
  readonly isReadOnly?: boolean;
}) {
  const { item } = props;
  const permKey = item.key === 'brand:ownership:hold' ? null : (item.key as BrandPermission);
  const actorHolds = Boolean(permKey && props.actorPermissions.has(permKey));
  const disabled = Boolean(props.isReadOnly) || !actorHolds;
  const isRoleSelected = Boolean(permKey && props.selectedPermissions?.has(permKey));
  const isInherited = Boolean(permKey && props.roleBasePermissions?.has(permKey));
  const overrideState = permKey ? (props.overrides?.get(permKey) ?? 'INHERIT') : 'INHERIT';
  const guidance = permKey ? BRAND_PERMISSION_GUIDANCE[permKey] : undefined;

  return (
    <div className='space-y-2.5 rounded-2xl border border-border px-3.5 py-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='font-semibold text-xs'>{item.label}</span>
        <div className='flex shrink-0 flex-wrap items-center gap-1.5'>
          {!actorHolds && <Badge variant='outline'>Above Your Role</Badge>}
          <Badge variant={resolveRiskBadgeVariant(item.riskLevel)}>{item.riskLabel}</Badge>
        </div>
      </div>

      <div className='space-y-1 text-xs leading-relaxed'>
        <p className='text-foreground/90'>
          <span className='font-medium text-muted-foreground'>What it means: </span>
          {guidance ? <RichGuidanceText spans={guidance.meaning} /> : item.description}
        </p>
        {guidance && (
          <p className='text-muted-foreground'>
            <span className='font-medium text-foreground/80'>
              Operational &amp; financial effect:{' '}
            </span>
            <RichGuidanceText spans={guidance.effect} />
          </p>
        )}
      </div>

      <div className='flex items-center justify-end border-t border-border/60 pt-2'>
        {props.mode === 'ROLE_SWITCH' ? (
          <Switch
            aria-label={item.label}
            isSelected={isRoleSelected}
            isDisabled={disabled}
            onChange={(selected) => {
              if (permKey) props.onToggleRolePermission?.(permKey, selected);
            }}
          />
        ) : (
          <OverrideTriStateControl
            state={overrideState}
            isInherited={isInherited}
            isDisabled={disabled}
            onChange={(next) => {
              if (permKey) props.onChangeOverride?.(permKey, next);
            }}
          />
        )}
      </div>
    </div>
  );
}

// Domain-grouped permission cards with section guidance, styled meaning/effect details, and controls
export function PermissionCatalogMatrix(props: {
  readonly catalog: readonly BrandPermissionCatalogEntry[];
  readonly actorPermissions: ReadonlySet<BrandPermission>;
  readonly mode: 'ROLE_SWITCH' | 'STAFF_OVERRIDE';
  readonly selectedPermissions?: ReadonlySet<BrandPermission>;
  readonly onToggleRolePermission?: (perm: BrandPermission, enabled: boolean) => void;
  readonly roleBasePermissions?: ReadonlySet<BrandPermission>;
  readonly overrides?: ReadonlyMap<BrandPermission, DirectOverrideState>;
  readonly onChangeOverride?: (perm: BrandPermission, next: DirectOverrideState) => void;
  readonly isReadOnly?: boolean;
}) {
  const sections = groupPermissionCatalog(props.catalog);

  return (
    <div className='space-y-4'>
      {sections.map((section) => (
        <Card key={section.group} size='sm'>
          <CardHeader>
            <CardTitle className='text-sm'>{section.title}</CardTitle>
            <CardDescription className='text-xs leading-relaxed'>
              {section.description}
            </CardDescription>
          </CardHeader>
          <CardContent className='space-y-2.5'>
            {section.items.map((item) => (
              <PermissionCatalogItemCard
                key={item.key}
                item={item}
                actorPermissions={props.actorPermissions}
                mode={props.mode}
                selectedPermissions={props.selectedPermissions}
                onToggleRolePermission={props.onToggleRolePermission}
                roleBasePermissions={props.roleBasePermissions}
                overrides={props.overrides}
                onChangeOverride={props.onChangeOverride}
                isReadOnly={props.isReadOnly}
              />
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
