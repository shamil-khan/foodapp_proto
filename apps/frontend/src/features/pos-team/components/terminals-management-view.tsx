import { Info, MonitorSmartphone, ShieldOff, UserCheck } from 'lucide-react';
import { useState } from 'react';
import type { PosDeviceSummary } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  useBranchDevicesQuery,
  useRevokePosDeviceMutation,
} from '@/features/pos-team/api/pos-team-api';
import { HardwareProvisioningCard } from '@/features/pos-team/components/hardware-provisioning-card';
import { TeamSettingsShell } from '@/features/pos-team/components/team-settings-shell';

function formatTerminalModeLabel(mode: string): string {
  if (mode === 'POS') return 'POS Register';
  if (mode === 'KDS') return 'Kitchen Display (KDS)';
  if (mode === 'KIOSK') return 'Self-Order Kiosk';
  return mode;
}

function TerminalActiveStaffPill(props: { readonly activeStaff: PosDeviceSummary['activeStaff'] }) {
  if (!props.activeStaff) {
    return (
      <span className='inline-flex items-center rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px] text-muted-foreground'>
        Signed Out / Idle
      </span>
    );
  }
  const codeSuffix = props.activeStaff.staffCode ? ` (#${props.activeStaff.staffCode})` : '';
  return (
    <span className='inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 font-medium text-[11px] text-sky-700 dark:text-sky-300'>
      <UserCheck className='size-3 shrink-0' />
      <span>
        Signed in: {props.activeStaff.fullName}
        {codeSuffix}
      </span>
    </span>
  );
}

function TerminalDeviceCard(props: {
  readonly device: PosDeviceSummary;
  readonly isConfirming: boolean;
  readonly isRevokePending: boolean;
  readonly onStartConfirm: () => void;
  readonly onCancelConfirm: () => void;
  readonly onConfirmRevoke: () => void;
}) {
  const { device: dev } = props;
  const isActive = dev.status === 'ACTIVE';
  return (
    <div className='flex flex-col justify-between gap-2.5 rounded-2xl border border-border p-3.5 text-xs'>
      <div className='flex items-start justify-between gap-2'>
        <div className='min-w-0 space-y-1'>
          <div className='flex items-center gap-2'>
            <Badge variant='outline' className='font-mono'>
              #{dev.stationNumber}
            </Badge>
            <span className='truncate font-semibold'>{dev.terminalLabel}</span>
          </div>
          <div className='flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground'>
            <Badge variant='secondary'>{formatTerminalModeLabel(dev.terminalMode)}</Badge>
            {dev.assetTag && <span>• Asset {dev.assetTag}</span>}
            {dev.lastSeenAt && (
              <span>• Active {new Date(dev.lastSeenAt).toLocaleDateString()}</span>
            )}
          </div>
          {isActive && (
            <div className='pt-0.5'>
              <TerminalActiveStaffPill activeStaff={dev.activeStaff} />
            </div>
          )}
        </div>
        <Badge variant={isActive ? 'default' : 'destructive'}>{dev.status}</Badge>
      </div>

      {isActive && (
        <div className='flex items-center justify-end gap-1.5 border-t border-border pt-2'>
          {!props.isConfirming ? (
            <Button size='xs' variant='destructive' onPress={props.onStartConfirm}>
              <ShieldOff className='size-3' />
              <span>Revoke Terminal</span>
            </Button>
          ) : (
            <>
              <Button size='xs' variant='ghost' onPress={props.onCancelConfirm}>
                Cancel
              </Button>
              <Button
                size='xs'
                variant='destructive'
                isDisabled={props.isRevokePending}
                onPress={props.onConfirmRevoke}>
                Confirm Revoke
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function TerminalsManagementView(props: {
  readonly brandId: string;
  readonly branchId: string;
}) {
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const devicesQuery = useBranchDevicesQuery(props.branchId, Boolean(props.branchId));
  const revokeMutation = useRevokePosDeviceMutation(props.branchId);
  const devices = devicesQuery.data ?? [];

  return (
    <TeamSettingsShell
      activeSection='TERMINALS'
      title='POS Terminals & Hardware'
      subtitle='Audit paired counter tills, KDS screens, and kiosks by 4-digit station number, or request pre-configured hardware.'>
      {revokeMutation.isError && (
        <p className='text-destructive text-xs'>{revokeMutation.error.message}</p>
      )}

      <div className='flex items-start gap-2.5 rounded-2xl border border-border bg-muted/50 px-3.5 py-3 text-xs'>
        <Info className='mt-0.5 size-4 shrink-0 text-primary' />
        <p className='text-muted-foreground leading-relaxed'>
          <strong className='text-foreground'>How to add a new terminal:</strong> Open your brand
          POS URL on the new tablet or browser, enter your staff username/code and desired 4-digit
          station number (<span className='font-mono'>0001–9999</span>), and approve with the
          6-digit OTP—or request pre-configured hardware below.
        </p>
      </div>

      <Card size='sm'>
        <CardHeader>
          <div className='flex items-center gap-2'>
            <MonitorSmartphone className='size-4 text-primary' />
            <CardTitle className='text-sm'>Paired Branch Terminals ({devices.length})</CardTitle>
          </div>
          <CardDescription className='text-xs'>
            Revoking a terminal blocks access immediately while retaining audit logs. Unpairing from
            a device frees its station number for reuse.
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-2.5'>
          {devices.length === 0 ? (
            <p className='text-muted-foreground text-xs'>No terminals paired to this branch yet.</p>
          ) : (
            <div className='grid gap-2.5 sm:grid-cols-2'>
              {devices.map((dev) => (
                <TerminalDeviceCard
                  key={dev.id}
                  device={dev}
                  isConfirming={confirmRevokeId === dev.id}
                  isRevokePending={revokeMutation.isPending}
                  onStartConfirm={() => setConfirmRevokeId(dev.id)}
                  onCancelConfirm={() => setConfirmRevokeId(null)}
                  onConfirmRevoke={() => {
                    revokeMutation.mutate(dev.id, {
                      onSuccess: () => setConfirmRevokeId(null),
                    });
                  }}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <HardwareProvisioningCard brandId={props.brandId} branchId={props.branchId} />
    </TeamSettingsShell>
  );
}
