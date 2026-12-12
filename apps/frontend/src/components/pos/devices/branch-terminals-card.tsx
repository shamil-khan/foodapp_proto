import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MonitorSmartphone, PackagePlus, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import type { TerminalMode } from '@/api/models.generated';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

interface PairedDeviceRow {
  id: string;
  deviceCode: string;
  terminalLabel: string;
  terminalMode: TerminalMode;
  status: 'ACTIVE' | 'REVOKED';
  lastSeenAt: string | null;
}

/**
 * Manager UI to audit/revoke paired POS terminals on the active branch and submit
 * hardware pre-provisioning requests to platform operations.
 */
export function BranchTerminalsCard(props: {
  readonly brandId: string;
  readonly branchId: string;
}) {
  const qc = useQueryClient();
  const canPairDevices = authStore.hasPermission('pos:devices:pair');

  const [quantity, setQuantity] = useState('1');
  const [reqMode, setReqMode] = useState<TerminalMode>('POS');
  const [shippingAddress, setShippingAddress] = useState('');
  const [hardwareNotes, setHardwareNotes] = useState('');

  const devicesQuery = useQuery({
    queryKey: [
      '/api/pos/devices',
      props.branchId,
    ],
    enabled: canPairDevices && Boolean(props.branchId),
    queryFn: async () => {
      const { data } = await api.GET('/api/pos/devices', {
        params: {
          query: {
            branchId: props.branchId,
          },
        },
      });
      return (data?.devices ?? []) as unknown as PairedDeviceRow[];
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (deviceId: string) => {
      await api.POST('/api/pos/devices/{deviceId}/revoke', {
        params: {
          path: {
            deviceId,
          },
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/devices',
          props.branchId,
        ],
      });
    },
  });

  const provisionRequestMutation = useMutation({
    mutationFn: async () => {
      await api.POST('/api/pos/device-provisioning-requests', {
        body: {
          brandId: props.brandId,
          branchId: props.branchId,
          quantity: Math.max(1, Math.min(25, Number(quantity) || 1)),
          terminalMode: reqMode,
          shippingAddress: shippingAddress.trim(),
          hardwareNotes: hardwareNotes.trim() || null,
        },
      });
    },
    onSuccess: () => {
      setShippingAddress('');
      setHardwareNotes('');
    },
  });

  if (!canPairDevices) return null;

  const devices = devicesQuery.data ?? [];
  const errorMsg = revokeMutation.error?.message ?? provisionRequestMutation.error?.message;

  return (
    <Card size='sm'>
      <CardHeader>
        <div className='flex items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <MonitorSmartphone className='size-4 text-primary' />
            <CardTitle>Branch POS Terminals ({devices.length})</CardTitle>
          </div>
          {provisionRequestMutation.isSuccess && (
            <Badge variant='secondary'>Hardware Request Submitted</Badge>
          )}
        </div>
        <CardDescription>
          Manage paired counter tills, KDS screens, and kiosks for this branch, or request
          pre-configured hardware.
        </CardDescription>
      </CardHeader>

      <CardContent className='space-y-4'>
        {errorMsg && <p className='text-destructive text-xs'>{errorMsg}</p>}

        {devices.length === 0 ? (
          <p className='text-muted-foreground text-xs'>No terminals paired to this branch yet.</p>
        ) : (
          <div className='grid gap-2 sm:grid-cols-2'>
            {devices.map((dev) => (
              <div
                key={dev.id}
                className='flex items-center justify-between gap-2 rounded-2xl border border-border px-3 py-2.5 text-xs'>
                <div className='min-w-0 space-y-0.5'>
                  <p className='truncate font-semibold'>{dev.terminalLabel}</p>
                  <p className='font-mono text-[11px] text-muted-foreground'>
                    {dev.deviceCode} • {dev.terminalMode}
                  </p>
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <Badge variant={dev.status === 'ACTIVE' ? 'default' : 'destructive'}>
                    {dev.status}
                  </Badge>
                  {dev.status === 'ACTIVE' && (
                    <Button
                      size='xs'
                      variant='destructive'
                      className='gap-1'
                      onPress={() => revokeMutation.mutate(dev.id)}
                      isDisabled={revokeMutation.isPending}>
                      <ShieldOff className='size-3' />
                      <span>Revoke</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className='space-y-2 border-t border-border pt-3'>
          <p className='font-semibold text-xs'>Request Pre-Configured Terminal Hardware</p>
          <div className='flex flex-wrap items-center gap-2'>
            <Input
              type='number'
              min={1}
              max={25}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder='Qty'
              className='w-20'
            />
            <div className='flex gap-1'>
              {(
                [
                  'POS',
                  'KDS',
                  'KIOSK',
                ] as const
              ).map((m) => (
                <Button
                  key={m}
                  size='xs'
                  variant={reqMode === m ? 'default' : 'outline'}
                  onPress={() => setReqMode(m)}>
                  {m}
                </Button>
              ))}
            </div>
            <Input
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder='Branch delivery address (min 5 chars)'
              className='min-w-48 flex-1'
            />
            <Input
              value={hardwareNotes}
              onChange={(e) => setHardwareNotes(e.target.value)}
              placeholder='Notes (optional)'
              className='max-w-44'
            />
            <Button
              size='sm'
              className='gap-1'
              onPress={() => provisionRequestMutation.mutate()}
              isDisabled={shippingAddress.trim().length < 5 || provisionRequestMutation.isPending}>
              <PackagePlus className='size-3.5' />
              <span>Request Terminals</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
