import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type { CapabilityDiffResult } from '@/features/pos-team/domain/permission-policy';

// Sticky inline warning & capability diff bar requiring explicit manager consent and audit reason
export function InlineHighRiskConsentBar(props: {
  readonly diff: CapabilityDiffResult;
  readonly roleChanged?: boolean;
  readonly consentAcknowledged: boolean;
  readonly onConsentChange: (checked: boolean) => void;
  readonly auditReason: string;
  readonly onAuditReasonChange: (reason: string) => void;
}) {
  if (!props.diff.requiresConsent && !props.diff.requiresAuditReason) {
    return null;
  }

  return (
    <div className='sticky bottom-3 z-20 space-y-3 rounded-3xl border border-amber-500/40 bg-background/95 p-4 shadow-lg backdrop-blur-md'>
      <div className='flex items-start gap-2.5'>
        <AlertTriangle className='mt-0.5 size-4 shrink-0 text-amber-500' />
        <div className='min-w-0 flex-1 space-y-1.5'>
          <p className='font-semibold text-xs'>
            {props.diff.requiresConsent
              ? 'Elevated Financial or Security Access Selected'
              : 'Role Change Audit Reason Required'}
          </p>
          <p className='text-muted-foreground text-xs'>
            {props.diff.requiresConsent
              ? 'You are granting capabilities that affect revenue settlement, refunds, or security administration. Review the elevated permissions below before saving:'
              : "Changing a staff member's branch operational role requires a short audit reason before saving."}
          </p>
          <div className='flex flex-wrap gap-1.5 pt-0.5'>
            {props.diff.consentRequiredEntries.map((entry) => (
              <Badge key={entry.key} variant='destructive'>
                +{entry.label}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      {props.diff.requiresAuditReason && (
        <div className='space-y-1.5'>
          <label htmlFor='high-risk-audit-reason' className='block font-medium text-xs'>
            Audit Reason (Required, min 3 characters)
          </label>
          <Input
            id='high-risk-audit-reason'
            value={props.auditReason}
            onChange={(e) => props.onAuditReasonChange(e.target.value)}
            placeholder={
              props.roleChanged
                ? 'e.g. Promoted to Shift Supervisor for evening floor coverage'
                : 'e.g. Shift supervisor authorized to handle floor refunds and comps'
            }
          />
        </div>
      )}

      {props.diff.requiresConsent && (
        <div className='flex items-start gap-2.5 pt-1 text-xs leading-relaxed select-none'>
          <Checkbox
            id='high-risk-consent-check'
            isSelected={props.consentAcknowledged}
            onChange={props.onConsentChange}
            className='mt-0.5'
          />
          <label
            htmlFor='high-risk-consent-check'
            className='flex-1 cursor-pointer text-foreground'>
            I confirm these elevated capabilities are necessary for this staff member or role.
          </label>
        </div>
      )}
    </div>
  );
}
