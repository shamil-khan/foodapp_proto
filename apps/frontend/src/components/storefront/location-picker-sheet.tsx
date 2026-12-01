import { Link } from '@tanstack/react-router';
import { Check, MapPin, Plus } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { ActorSource, authStore } from '@/lib/auth-store';
import { customerPreferencesStore } from '@/lib/idb-customer-store';
import { formatUkLocationLabel, UK_COUNTIES_AND_CITIES } from '@/lib/uk-locations';

export function LocationPickerSheet() {
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const customerState = useSyncExternalStore(
    customerPreferencesStore.subscribe,
    customerPreferencesStore.getSnapshot,
  );

  const [cityInput, setCityInput] = useState(customerState.activeLocation.city);
  const [sectorInput, setSectorInput] = useState(customerState.activeLocation.postcodeSector);
  const [error, setError] = useState<string | null>(null);

  const handleApplyLocation = () => {
    const cleanCity = cityInput.trim();
    const cleanSector = sectorInput.trim().toUpperCase();
    if (cleanCity.length < 2 || cleanSector.length < 2) {
      setError('Enter a valid UK city and postcode sector (e.g. London, SW1A).');
      return;
    }
    setError(null);
    const matchedCounty =
      UK_COUNTIES_AND_CITIES.find((g) =>
        g.cities.some((c) => c.city.toLowerCase() === cleanCity.toLowerCase()),
      )?.county ?? null;

    void customerPreferencesStore.setActiveLocation({
      label: formatUkLocationLabel({
        city: cleanCity,
        postcodeSector: cleanSector,
      }),
      city: cleanCity,
      county: matchedCounty,
      postcodeSector: cleanSector,
      source: 'USER_CHOSEN',
    });
  };

  return (
    <SheetTrigger>
      <Button variant='outline' size='sm' className='rounded-full'>
        <MapPin className='size-3.5 text-primary' />
        <span className='max-w-[160px] truncate'>{customerState.activeLocation.label}</span>
      </Button>
      <SheetContent side='right' className='w-full sm:max-w-md'>
        <SheetHeader>
          <SheetTitle>Delivery Location</SheetTitle>
          <SheetDescription>
            Set your UK city and postcode sector to match nearby kitchens.
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-5 overflow-y-auto px-6'>
          <div className='space-y-2'>
            <label
              htmlFor='uk-city-input'
              className='font-medium text-muted-foreground text-xs uppercase tracking-wide'>
              UK City &amp; Postcode Sector
            </label>
            <div className='flex gap-2'>
              <Input
                id='uk-city-input'
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                placeholder='London'
              />
              <Input
                id='uk-sector-input'
                value={sectorInput}
                onChange={(e) => setSectorInput(e.target.value)}
                placeholder='SW1A'
                className='w-28 uppercase'
              />
              <Button onPress={handleApplyLocation}>Apply</Button>
            </div>
            {error && <p className='text-destructive text-xs'>{error}</p>}
          </div>

          {customerState.addresses.length > 0 && (
            <div className='space-y-2'>
              <p className='font-medium text-muted-foreground text-xs uppercase tracking-wide'>
                Saved Addresses
              </p>
              <div className='space-y-2'>
                {customerState.addresses.map((addr) => {
                  const isSelected = addr.id === customerState.activeLocation.addressId;
                  return (
                    <button
                      key={addr.id}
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
                      className='flex w-full items-center justify-between rounded-3xl border border-border p-3.5 text-left transition hover:bg-muted/60'>
                      <div className='flex items-start gap-2.5'>
                        <MapPin className='mt-0.5 size-4 text-primary' />
                        <div>
                          <p className='font-medium text-sm'>{addr.label}</p>
                          <p className='text-muted-foreground text-xs'>
                            {addr.streetAddress}, {addr.city} ({addr.postcodeSector})
                          </p>
                        </div>
                      </div>
                      {isSelected && <Check className='size-4 text-primary' />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <SheetFooter>
          {session?.actorSource === ActorSource.CUSTOMER ? (
            <Link
              to='/account/addresses'
              className='inline-flex w-full items-center justify-center gap-2 rounded-full bg-secondary px-4 py-2.5 font-medium text-secondary-foreground text-sm'>
              <Plus className='size-4' />
              <span>Manage Saved Addresses</span>
            </Link>
          ) : (
            <Link
              to='/account/login'
              className='inline-flex w-full items-center justify-center rounded-full bg-secondary px-4 py-2.5 font-medium text-secondary-foreground text-sm'>
              Sign in to sync saved addresses
            </Link>
          )}
        </SheetFooter>
      </SheetContent>
    </SheetTrigger>
  );
}
