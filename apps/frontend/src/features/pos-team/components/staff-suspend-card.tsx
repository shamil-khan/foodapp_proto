import { useNavigate } from '@tanstack/react-router';
import { AlertTriangle, Ban, RotateCcw, Trash2, UserX } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useOffboardPosStaffMutation,
  useReinstatePosStaffMutation,
  useSuspendPosStaffMutation,
} from '@/features/pos-team/api/pos-team-api';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';
import { APP_ROUTES } from '@/lib/app-routes';

function renderSuspendedPanel(props: {
  readonly suspensionReason?: string | null;
  readonly suspendedAt?: string | null;
  readonly reinstateNote: string;
  readonly onNoteChange: (val: string) => void;
  readonly isPending: boolean;
  readonly onReinstate: () => void;
}) {
  return (
    <div className='space-y-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-3.5'>
      <div className='flex items-start gap-2.5'>
        <Ban className='mt-0.5 size-4 shrink-0 text-destructive' />
        <div className='space-y-1'>
          <p className='font-semibold text-destructive text-xs'>Account Currently Suspended</p>
          {props.suspensionReason && (
            <p className='text-foreground text-xs'>Reason: {props.suspensionReason}</p>
          )}
          {props.suspendedAt && (
            <p className='text-[11px] text-muted-foreground'>
              Suspended on {new Date(props.suspendedAt).toLocaleString()}
            </p>
          )}
        </div>
      </div>
      <div className='space-y-1.5'>
        <label htmlFor='reinstate-note' className='block font-medium text-xs'>
          Reinstatement Note (Optional)
        </label>
        <Input
          id='reinstate-note'
          value={props.reinstateNote}
          onChange={(e) => props.onNoteChange(e.target.value)}
          placeholder='e.g. Returned from scheduled leave'
        />
      </div>
      <div className='flex justify-end'>
        <Button size='sm' isDisabled={props.isPending} onPress={props.onReinstate}>
          <RotateCcw className='size-3.5' />
          <span>{props.isPending ? 'Reinstating...' : 'Reinstate Staff Member'}</span>
        </Button>
      </div>
    </div>
  );
}

function renderActiveSuspendPanel(props: {
  readonly suspensionReason: string;
  readonly onReasonChange: (val: string) => void;
  readonly isPending: boolean;
  readonly onSuspend: () => void;
}) {
  return (
    <div className='space-y-3 rounded-2xl border border-border bg-muted/25 p-3.5'>
      <div className='space-y-1'>
        <p className='font-semibold text-xs'>Temporary Suspension</p>
        <p className='text-[11px] text-muted-foreground leading-relaxed'>
          Immediately blocks password login and POS keypad PIN unlock while preserving profile,
          keypad code, and branch role.
        </p>
      </div>
      <div className='space-y-1.5'>
        <label htmlFor='suspension-reason' className='block font-medium text-xs'>
          Suspension Reason (Required, min 5 characters)
        </label>
        <Input
          id='suspension-reason'
          value={props.suspensionReason}
          onChange={(e) => props.onReasonChange(e.target.value)}
          placeholder='e.g. Extended medical leave or shift audit review'
        />
      </div>
      <div className='flex justify-end'>
        <Button
          size='sm'
          variant='destructive'
          isDisabled={props.suspensionReason.trim().length < 5 || props.isPending}
          onPress={props.onSuspend}>
          <UserX className='size-3.5' />
          <span>{props.isPending ? 'Suspending...' : 'Suspend Staff Member'}</span>
        </Button>
      </div>
    </div>
  );
}

function renderOffboardPanel(props: {
  readonly targetStaffName: string;
  readonly confirmOffboard: boolean;
  readonly onSetConfirm: (next: boolean) => void;
  readonly isPending: boolean;
  readonly onOffboard: () => void;
}) {
  return (
    <div className='space-y-2.5 rounded-2xl border border-border/70 bg-background p-3.5'>
      <div className='flex items-start justify-between gap-3'>
        <div className='space-y-0.5'>
          <p className='font-semibold text-xs'>Permanent Offboarding</p>
          <p className='text-[11px] text-muted-foreground leading-relaxed'>
            Removes this staff member from active rosters and frees their keypad Staff Code while
            keeping username reserved.
          </p>
        </div>
        {!props.confirmOffboard && (
          <Button
            size='xs'
            variant='outline'
            className='shrink-0 text-destructive hover:bg-destructive/10'
            onPress={() => props.onSetConfirm(true)}>
            <Trash2 className='size-3.5' />
            <span>Offboard</span>
          </Button>
        )}
      </div>
      {props.confirmOffboard && (
        <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5'>
          <span className='flex items-center gap-1.5 font-medium text-destructive text-xs'>
            <AlertTriangle className='size-3.5 shrink-0' />
            <span>Confirm permanent offboarding of {props.targetStaffName}?</span>
          </span>
          <div className='flex items-center gap-1.5'>
            <Button size='xs' variant='ghost' onPress={() => props.onSetConfirm(false)}>
              Cancel
            </Button>
            <Button
              size='xs'
              variant='destructive'
              isDisabled={props.isPending}
              onPress={props.onOffboard}>
              {props.isPending ? 'Offboarding...' : 'Confirm Offboard'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function StaffSuspendCard(props: {
  readonly staffId: string;
  readonly targetStaffName: string;
  readonly isTargetOwner: boolean;
  readonly isTargetBrandAdmin: boolean;
  readonly isSuspended: boolean;
  readonly suspendedAt?: string | null;
  readonly suspensionReason?: string | null;
  readonly actorHasBrandOwnership: boolean;
  readonly isSelf: boolean;
}) {
  const navigate = useNavigate();
  const [suspensionReason, setSuspensionReason] = useState('');
  const [reinstateNote, setReinstateNote] = useState('');
  const [confirmOffboard, setConfirmOffboard] = useState(false);

  const suspendMutation = useSuspendPosStaffMutation(props.staffId);
  const reinstateMutation = useReinstatePosStaffMutation(props.staffId);
  const offboardMutation = useOffboardPosStaffMutation(props.staffId);

  if (props.isSelf || props.isTargetOwner) return null;
  if (props.isTargetBrandAdmin && !props.actorHasBrandOwnership) return null;

  const handleSuspend = () => {
    const cleanReason = suspensionReason.trim();
    if (cleanReason.length < 5) return;
    suspendMutation.mutate(
      {
        suspensionReason: cleanReason,
      },
      {
        onSuccess: () => {
          setSuspensionReason('');
          toast.success(`${props.targetStaffName} has been suspended.`);
        },
      },
    );
  };

  const handleReinstate = () => {
    reinstateMutation.mutate(
      {
        auditReason: reinstateNote.trim() || undefined,
      },
      {
        onSuccess: () => {
          setReinstateNote('');
          toast.success(`${props.targetStaffName} has been reinstated.`);
        },
      },
    );
  };

  const handleOffboard = () => {
    offboardMutation.mutate(undefined, {
      onSuccess: () => {
        toast.success(`${props.targetStaffName} has been offboarded.`);
        void navigate({
          to: APP_ROUTES.POS.TEAM.ROOT,
        });
      },
    });
  };

  const errorMessage =
    suspendMutation.error?.message ??
    reinstateMutation.error?.message ??
    offboardMutation.error?.message;

  return (
    <CollapsiblePanelCard
      title='Account Status, Suspension & Offboarding'
      summary={
        props.isSuspended
          ? `Suspended — ${props.suspensionReason ?? 'Login & PIN unlock disabled'}`
          : 'Temporarily suspend shift access or permanently offboard this staff member.'
      }
      defaultOpen={props.isSuspended}
      headerAction={
        <Badge variant={props.isSuspended ? 'destructive' : 'outline'}>
          {props.isSuspended ? 'Suspended' : 'Active'}
        </Badge>
      }>
      {errorMessage && (
        <p className='rounded-2xl bg-destructive/10 px-3 py-2 text-destructive text-xs'>
          {errorMessage}
        </p>
      )}

      {props.isSuspended
        ? renderSuspendedPanel({
            suspensionReason: props.suspensionReason,
            suspendedAt: props.suspendedAt,
            reinstateNote,
            onNoteChange: setReinstateNote,
            isPending: reinstateMutation.isPending,
            onReinstate: handleReinstate,
          })
        : renderActiveSuspendPanel({
            suspensionReason,
            onReasonChange: setSuspensionReason,
            isPending: suspendMutation.isPending,
            onSuspend: handleSuspend,
          })}
      {renderOffboardPanel({
        targetStaffName: props.targetStaffName,
        confirmOffboard,
        onSetConfirm: setConfirmOffboard,
        isPending: offboardMutation.isPending,
        onOffboard: handleOffboard,
      })}
    </CollapsiblePanelCard>
  );
}
