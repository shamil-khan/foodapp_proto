import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, PowerOff } from 'lucide-react';
import { useState } from 'react';
import { deactivateBrandBranch, relocateBrandBranch } from '@/api/modules/brand-catalog.api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';

// Inline collapsible panel for audited branch relocation and permanent deactivation
export function BranchLifecyclePanel(props: {
  readonly branchId: string;
  readonly branchName: string;
  readonly currentCity: string;
  readonly currentPostcodeSector: string;
  readonly currentStreetAddress: string;
  readonly canRelocate: boolean;
  readonly canDeactivate: boolean;
}) {
  const qc = useQueryClient();
  const [city, setCity] = useState(props.currentCity);
  const [postcodeSector, setPostcodeSector] = useState(props.currentPostcodeSector);
  const [streetAddress, setStreetAddress] = useState(props.currentStreetAddress);
  const [relocationReason, setRelocationReason] = useState('');
  const [deactivationReason, setDeactivationReason] = useState('');

  const invalidateBranches = () =>
    qc.invalidateQueries({
      queryKey: [
        'pos-branches',
      ],
    });

  const relocateMutation = useMutation({
    mutationFn: () =>
      relocateBrandBranch(props.branchId, {
        city: city.trim(),
        postcodeSector: postcodeSector.trim(),
        streetAddress: streetAddress.trim(),
        relocationReason: relocationReason.trim(),
      }),
    onSuccess: () => {
      setRelocationReason('');
      void invalidateBranches();
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: () =>
      deactivateBrandBranch(props.branchId, {
        deactivationReason: deactivationReason.trim(),
      }),
    onSuccess: () => {
      setDeactivationReason('');
      void invalidateBranches();
    },
  });

  if (!props.canRelocate && !props.canDeactivate) return null;

  const errorMsg = relocateMutation.error?.message ?? deactivateMutation.error?.message;

  return (
    <CollapsiblePanelCard
      title={`Lifecycle Governance — ${props.branchName}`}
      summary='Relocate physical premises or permanently deactivate this branch with an audit trail.'>
      {errorMsg && (
        <Alert variant='destructive'>
          <AlertDescription className='text-xs'>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {props.canRelocate && (
        <div className='space-y-2.5 rounded-2xl border border-border/60 bg-muted/25 p-3.5 text-xs'>
          <p className='flex items-center gap-1.5 font-semibold'>
            <MapPin className='size-3.5 text-primary' />
            <span>Relocate Branch Address</span>
          </p>
          <div className='grid gap-2 sm:grid-cols-3'>
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder='City' />
            <Input
              value={postcodeSector}
              onChange={(e) => setPostcodeSector(e.target.value)}
              placeholder='Postcode Sector'
            />
            <Input
              value={streetAddress}
              onChange={(e) => setStreetAddress(e.target.value)}
              placeholder='Street Address'
            />
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <Input
              value={relocationReason}
              onChange={(e) => setRelocationReason(e.target.value)}
              placeholder='Audit reason for relocation (min 5 chars)'
              className='min-w-56 flex-1'
            />
            <Button
              size='sm'
              onPress={() => relocateMutation.mutate()}
              isDisabled={relocationReason.trim().length < 5 || relocateMutation.isPending}>
              {relocateMutation.isPending ? 'Updating...' : 'Confirm Relocation'}
            </Button>
          </div>
        </div>
      )}

      {props.canDeactivate && (
        <div className='space-y-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs'>
          <p className='flex items-center gap-1.5 font-semibold text-destructive'>
            <PowerOff className='size-3.5' />
            <span>Deactivate Branch Permanently</span>
          </p>
          <div className='flex flex-wrap items-center gap-2'>
            <Input
              value={deactivationReason}
              onChange={(e) => setDeactivationReason(e.target.value)}
              placeholder='Audit reason for closing branch (min 5 chars)'
              className='min-w-56 flex-1'
            />
            <Button
              size='sm'
              variant='destructive'
              onPress={() => deactivateMutation.mutate()}
              isDisabled={deactivationReason.trim().length < 5 || deactivateMutation.isPending}>
              {deactivateMutation.isPending ? 'Closing...' : 'Deactivate Branch'}
            </Button>
          </div>
        </div>
      )}
    </CollapsiblePanelCard>
  );
}
