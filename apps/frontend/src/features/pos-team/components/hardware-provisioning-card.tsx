import { PackagePlus } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useCreateDeviceProvisioningMutation,
  useDeviceProvisioningRequestsQuery,
} from '@/features/pos-team/api/pos-team-api';
import { CollapsiblePanelCard } from '@/features/pos-team/components/collapsible-panel-card';

export function HardwareProvisioningCard(props: {
  readonly brandId: string;
  readonly branchId: string;
}) {
  const [quantity, setQuantity] = useState('1');
  const [shippingAddress, setShippingAddress] = useState('');
  const [hardwareNotes, setHardwareNotes] = useState('');

  const requestsQuery = useDeviceProvisioningRequestsQuery(true);
  const provisionMutation = useCreateDeviceProvisioningMutation();
  const branchRequests = (requestsQuery.data ?? []).filter((r) => r.branchId === props.branchId);

  const handleSubmit = () => {
    provisionMutation.mutate(
      {
        brandId: props.brandId,
        branchId: props.branchId,
        quantity: Math.max(1, Math.min(25, Number(quantity) || 1)),
        terminalMode: 'POS',
        shippingAddress: shippingAddress.trim(),
        hardwareNotes: hardwareNotes.trim() || null,
      },
      {
        onSuccess: () => {
          setShippingAddress('');
          setHardwareNotes('');
        },
      },
    );
  };

  return (
    <CollapsiblePanelCard
      title='Request Pre-Configured Terminal Hardware'
      summary='Order pre-paired devices shipped ready for counter tills, kitchen displays, or kiosks.'
      badgeLabel={branchRequests.length > 0 ? `${branchRequests.length} Requested` : undefined}
      defaultOpen={branchRequests.length > 0}>
      <div className='space-y-4 text-xs'>
        {provisionMutation.isError && (
          <p className='text-destructive text-xs'>{provisionMutation.error.message}</p>
        )}
        {provisionMutation.isSuccess && (
          <p className='rounded-2xl bg-emerald-500/10 px-3.5 py-2 text-emerald-700 dark:text-emerald-300'>
            Hardware provisioning request submitted to platform operations.
          </p>
        )}

        <div className='max-w-xl space-y-4'>
          <div className='space-y-1.5'>
            <label htmlFor='hw-request-qty' className='block font-medium'>
              Quantity (1–25 devices)
            </label>
            <Input
              id='hw-request-qty'
              type='number'
              min={1}
              max={25}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className='w-28 font-mono'
            />
            <p className='text-[11px] text-muted-foreground'>
              Each pre-configured device works interchangeably as a counter register, kitchen
              screen, or self-order kiosk.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label htmlFor='hw-request-address' className='block font-medium'>
              Branch Delivery Address (Required)
            </label>
            <Input
              id='hw-request-address'
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder='e.g. 42 Clifton Down Road, Bristol, BS8 4AH'
            />
            <p className='text-[11px] text-muted-foreground'>
              Physical branch location where pre-paired hardware will be shipped.
            </p>
          </div>

          <div className='space-y-1.5'>
            <label htmlFor='hw-request-notes' className='block font-medium'>
              Mounting &amp; Accessory Notes (Optional)
            </label>
            <Input
              id='hw-request-notes'
              value={hardwareNotes}
              onChange={(e) => setHardwareNotes(e.target.value)}
              placeholder='e.g. Countertop swivel stand, thermal receipt printer, or kitchen wall-mount'
            />
            <p className='text-[11px] text-muted-foreground'>
              Specify stands, wall brackets, cash drawers, or receipt printers needed for setup.
            </p>
          </div>
        </div>

        <Button
          size='sm'
          isDisabled={shippingAddress.trim().length < 5 || provisionMutation.isPending}
          onPress={handleSubmit}>
          <PackagePlus className='size-3.5' />
          <span>
            {provisionMutation.isPending
              ? 'Submitting Request...'
              : 'Request Pre-Configured Terminals'}
          </span>
        </Button>

        {branchRequests.length > 0 && (
          <div className='space-y-2 border-t border-border pt-3'>
            <p className='font-semibold text-xs'>
              Submitted Hardware Requests ({branchRequests.length})
            </p>
            {branchRequests.map((req) => (
              <div
                key={req.id}
                className='flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border px-3 py-2 text-xs'>
                <div className='min-w-0 flex-1 space-y-0.5'>
                  <p className='font-semibold'>
                    {req.quantity} {req.quantity === 1 ? 'Terminal' : 'Terminals'}
                  </p>
                  <p className='truncate text-muted-foreground'>{req.shippingAddress}</p>
                </div>
                <Badge variant={req.status === 'PRE_PROVISIONED' ? 'default' : 'secondary'}>
                  {req.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </CollapsiblePanelCard>
  );
}
