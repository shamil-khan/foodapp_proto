import { createFileRoute } from '@tanstack/react-router';
import { Check, MapPin, Plus, Trash2 } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authStore } from '@/lib/auth-store';
import { customerPreferencesStore } from '@/lib/idb-customer-store';

export const Route = createFileRoute('/account/addresses')({
  component: CustomerAddressesPage,
});

function CustomerAddressesPage() {
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const customerState = useSyncExternalStore(
    customerPreferencesStore.subscribe,
    customerPreferencesStore.getSnapshot,
  );

  const [label, setLabel] = useState('Home');
  const [recipientName, setRecipientName] = useState(session?.name ?? '');
  const [streetAddress, setStreetAddress] = useState('');
  const [city, setCity] = useState('London');
  const [postcodeSector, setPostcodeSector] = useState('');

  const handleAdd = () => {
    if (!streetAddress.trim() || !postcodeSector.trim()) return;
    void customerPreferencesStore.addAddress({
      label: label.trim() || 'Saved Address',
      recipientName: recipientName.trim() || session?.name || 'Customer',
      streetAddress: streetAddress.trim(),
      city: city.trim() || 'London',
      county: null,
      postcodeSector: postcodeSector.trim().toUpperCase(),
    });
    setStreetAddress('');
    setPostcodeSector('');
  };

  return (
    <CustomerShell>
      <div className='mx-auto max-w-2xl space-y-6'>
        <div>
          <h1 className='font-bold text-2xl'>Saved UK Delivery Addresses</h1>
          <p className='text-muted-foreground text-sm'>
            Select an active delivery address for checkout and branch matching.
          </p>
        </div>

        <div className='space-y-3 rounded-4xl border border-border bg-card p-5'>
          <h2 className='font-semibold text-base'>Add New Address</h2>
          <div className='grid gap-3 sm:grid-cols-2'>
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder='Label (Home, Work)'
            />
            <Input
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder='Recipient Name'
            />
            <Input
              value={streetAddress}
              onChange={(e) => setStreetAddress(e.target.value)}
              placeholder='Street & Building'
            />
            <Input value={city} onChange={(e) => setCity(e.target.value)} placeholder='City' />
            <Input
              value={postcodeSector}
              onChange={(e) => setPostcodeSector(e.target.value)}
              placeholder='UK Postcode Sector (SW1A 1AA)'
              className='uppercase sm:col-span-2'
            />
          </div>
          <Button onPress={handleAdd}>
            <Plus className='size-4' />
            <span>Save Address</span>
          </Button>
        </div>

        <div className='space-y-3'>
          {customerState.addresses.map((addr) => {
            const active = addr.id === customerState.activeLocation.addressId;
            return (
              <div
                key={addr.id}
                className='flex items-center justify-between rounded-3xl border border-border bg-card p-4'>
                <button
                  type='button'
                  onClick={() =>
                    void customerPreferencesStore.setActiveLocation({
                      label: `${addr.label} — ${addr.city} (${addr.postcodeSector})`,
                      city: addr.city,
                      county: addr.county,
                      postcodeSector: addr.postcodeSector,
                      source: 'SAVED_ADDRESS',
                      addressId: addr.id,
                    })
                  }
                  className='flex items-start gap-3 text-left'>
                  <MapPin className='mt-0.5 size-5 text-primary' />
                  <div>
                    <p className='font-semibold text-sm'>{addr.label}</p>
                    <p className='text-muted-foreground text-xs'>
                      {addr.streetAddress}, {addr.city} • {addr.postcodeSector}
                    </p>
                  </div>
                </button>
                <div className='flex items-center gap-2'>
                  {active && (
                    <span className='inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary text-xs'>
                      <Check className='size-3.5' />
                      Active
                    </span>
                  )}
                  <Button
                    variant='ghost'
                    size='sm'
                    onPress={() => void customerPreferencesStore.removeAddress(addr.id)}>
                    <Trash2 className='size-4 text-destructive' />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </CustomerShell>
  );
}
