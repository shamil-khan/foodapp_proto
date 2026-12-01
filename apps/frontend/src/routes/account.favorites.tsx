import { createFileRoute, Link } from '@tanstack/react-router';
import { Heart, Store } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { Button } from '@/components/ui/button';
import { customerPreferencesStore } from '@/lib/idb-customer-store';

export const Route = createFileRoute('/account/favorites')({
  component: CustomerFavoritesPage,
});

function CustomerFavoritesPage() {
  const customerState = useSyncExternalStore(
    customerPreferencesStore.subscribe,
    customerPreferencesStore.getSnapshot,
  );

  return (
    <CustomerShell>
      <div className='mx-auto max-w-2xl space-y-6'>
        <div>
          <h1 className='font-bold text-2xl'>Saved Kitchens &amp; Branches</h1>
          <p className='text-muted-foreground text-sm'>
            Quickly jump back to your favourite UK restaurants and home kitchens.
          </p>
        </div>

        {customerState.favorites.length === 0 ? (
          <div className='rounded-4xl border border-border bg-card p-8 text-center'>
            <Heart className='mx-auto mb-2 size-8 text-muted-foreground' />
            <p className='font-medium text-sm'>No saved kitchens yet</p>
            <Link
              to='/'
              className='mt-3 inline-block rounded-full bg-primary px-4 py-2 font-medium text-primary-foreground text-xs'>
              Explore Kitchens
            </Link>
          </div>
        ) : (
          <div className='space-y-3'>
            {customerState.favorites.map((fav) => (
              <div
                key={fav.id}
                className='flex items-center justify-between rounded-3xl border border-border bg-card p-4'>
                {fav.brandHandle ? (
                  <Link
                    to='/$brandHandle'
                    params={{
                      brandHandle: fav.brandHandle,
                    }}
                    className='flex items-center gap-3'>
                    <Store className='size-5 text-primary' />
                    <div>
                      <p className='font-semibold text-sm'>{fav.titleSnapshot}</p>
                      <p className='text-muted-foreground text-xs'>
                        {fav.subtitleSnapshot ?? `@${fav.brandHandle}`}
                      </p>
                    </div>
                  </Link>
                ) : (
                  <div className='flex items-center gap-3'>
                    <Store className='size-5 text-primary' />
                    <div>
                      <p className='font-semibold text-sm'>{fav.titleSnapshot}</p>
                      {fav.subtitleSnapshot && (
                        <p className='text-muted-foreground text-xs'>{fav.subtitleSnapshot}</p>
                      )}
                    </div>
                  </div>
                )}
                <Button
                  variant='ghost'
                  size='sm'
                  onPress={() =>
                    void customerPreferencesStore.toggleFavorite({
                      targetType: fav.targetType,
                      targetId: fav.targetId,
                      titleSnapshot: fav.titleSnapshot,
                      subtitleSnapshot: fav.subtitleSnapshot,
                      imageUrlSnapshot: fav.imageUrlSnapshot,
                      brandHandle: fav.brandHandle,
                      branchId: fav.branchId,
                      cityKey: fav.cityKey,
                      branchKey: fav.branchKey,
                    })
                  }>
                  <Heart className='size-4 fill-rose-500 text-rose-500' />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </CustomerShell>
  );
}
