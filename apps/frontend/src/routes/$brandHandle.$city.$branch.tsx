import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Heart, Tag } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { DishArtwork } from '@/components/storefront/dish-artwork';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { ActorSource, authStore } from '@/lib/auth-store';
import { customerBasketStore } from '@/lib/customer-basket-store';
import { formatPrice } from '@/lib/format';
import { customerPreferencesStore } from '@/lib/idb-customer-store';

interface BranchMenuSnapshot {
  branchId: string;
  brandName: string;
  currencyCode?: string;
  branchName: string;
  categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      basePrice: string;
      effectivePrice: string;
      isAvailable: boolean;
      allergenFlags: string[];
      ingredientTags: string[];
    }>;
  }>;
}

interface ResolvedBranchPayload {
  branch: {
    id: string;
    name: string;
    city: string;
    postcodeSector: string;
    operationalStatus: string;
    brandType: string;
    dropPointConfig: {
      label: string;
      areaLocality?: string;
      instructions?: string;
    } | null;
  };
  brand: {
    name: string;
    handle: string;
    currencyCode?: string;
  };
}

export const Route = createFileRoute('/$brandHandle/$city/$branch')({
  loader: async ({ context, params }) => {
    const resolved = await context.queryClient.ensureQueryData(
      apiQueries.getApiBrandsByBrandByCityByBranch({
        path: {
          brand: params.brandHandle,
          city: params.city,
          branch: params.branch,
        },
      }),
    );
    const payload = resolved.data as unknown as ResolvedBranchPayload | undefined;
    if (payload?.branch?.id) {
      await context.queryClient.ensureQueryData(
        apiQueries.getApiCatalogBranchesByBranchIdMenu({
          path: {
            branchId: payload.branch.id,
          },
        }),
      );
    }
    return resolved;
  },
  component: BranchStorefrontMenuPage,
});

function BranchStorefrontMenuPage() {
  const { brandHandle, city, branch } = Route.useParams();
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const customerState = useSyncExternalStore(
    customerPreferencesStore.subscribe,
    customerPreferencesStore.getSnapshot,
  );
  const basket = useSyncExternalStore(
    customerBasketStore.subscribe,
    customerBasketStore.getSnapshot,
  );

  const [tagFilter, setTagFilter] = useState('');

  const { data: branchResp } = useSuspenseQuery(
    apiQueries.getApiBrandsByBrandByCityByBranch({
      path: {
        brand: brandHandle,
        city,
        branch,
      },
    }),
  );

  const resolved = branchResp.data as unknown as ResolvedBranchPayload;
  const branchId = resolved.branch.id;
  const isFav = customerState.favorites.some(
    (f) => f.targetType === 'BRANCH' && f.targetId === branchId,
  );

  const { data: menuResp } = useSuspenseQuery(
    apiQueries.getApiCatalogBranchesByBranchIdMenu({
      path: {
        branchId,
      },
      query: tagFilter.trim()
        ? {
            tag: tagFilter.trim(),
          }
        : undefined,
    }),
  );
  const menu = menuResp.data as unknown as BranchMenuSnapshot;
  const currencyCode = menu?.currencyCode ?? resolved.brand.currencyCode;

  const syncCartMutation = useMutation({
    mutationFn: async () => {
      if (session?.actorSource !== ActorSource.CUSTOMER) return;
      const snap = customerBasketStore.getSnapshot();
      await api.PUT('/api/orders/cart/{branchId}', {
        params: {
          path: {
            branchId,
          },
        },
        body: {
          orderSource: snap.orderSource,
          lines: snap.lines.map((l) => ({
            catalogItemId: l.catalogItemId,
            quantity: l.quantity,
          })),
        },
      });
    },
  });

  const updateItemQty = async (
    item: {
      id: string;
      name: string;
      effectivePrice: string;
    },
    delta: number,
  ) => {
    await customerBasketStore.addOrIncrementItem({
      branch: {
        branchId,
        brandHandle: resolved.brand.handle,
        brandName: resolved.brand.name,
        currencyCode,
        branchName: resolved.branch.name,
        cityKey: city,
        branchKey: branch,
      },
      item: {
        catalogItemId: item.id,
        name: item.name,
        unitPrice: Number(item.effectivePrice),
      },
      delta,
    });
    syncCartMutation.mutate();
  };
  return (
    <CustomerShell>
      <div className='space-y-6 pb-20'>
        <header className='flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5'>
          <div className='space-y-1'>
            <div className='flex items-center gap-2'>
              <h1 className='font-bold text-2xl'>
                {resolved.brand.name} — {resolved.branch.name}
              </h1>
              <Badge>{resolved.branch.operationalStatus}</Badge>
            </div>
            <p className='text-muted-foreground text-sm'>
              {resolved.branch.city} • {resolved.branch.postcodeSector}
            </p>
            {resolved.branch.dropPointConfig && (
              <p className='text-muted-foreground text-xs'>
                Collection Drop-Point: {resolved.branch.dropPointConfig.label}
              </p>
            )}
          </div>

          <div className='flex items-center gap-3'>
            <Button
              variant='outline'
              size='sm'
              onPress={() =>
                void customerPreferencesStore.toggleFavorite({
                  targetType: 'BRANCH',
                  targetId: branchId,
                  titleSnapshot: `${resolved.brand.name} — ${resolved.branch.name}`,
                  subtitleSnapshot: `${resolved.branch.city} • ${resolved.branch.postcodeSector}`,
                  imageUrlSnapshot: null,
                  brandHandle: resolved.brand.handle,
                  branchId,
                  cityKey: city,
                  branchKey: branch,
                })
              }>
              <Heart className={`size-4 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
              {isFav ? 'Saved' : 'Save'}
            </Button>
            <Link
              to='/$brandHandle'
              params={{
                brandHandle,
              }}
              className='text-sm underline'>
              All Locations
            </Link>
          </div>
        </header>

        <div className='flex items-center gap-2'>
          <Tag className='size-4 text-muted-foreground' />
          <Input
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            placeholder='Filter by dietary/ingredient tag (e.g. #halal, #vegan, #spicy)'
            className='max-w-sm'
          />
        </div>

        {(menu?.categories ?? []).map((category) => (
          <section key={category.id} className='space-y-3'>
            <h2 className='font-semibold text-lg'>{category.name}</h2>
            <div className='grid gap-4 sm:grid-cols-2'>
              {category.items.map((item) => {
                const qty =
                  basket.branchId === branchId
                    ? (basket.lines.find((l) => l.catalogItemId === item.id)?.quantity ?? 0)
                    : 0;
                return (
                  <Card key={item.id} size='sm' className='overflow-hidden pt-0'>
                    <DishArtwork
                      categoryName={category.name}
                      itemName={item.name}
                      tags={item.ingredientTags}
                      className='h-32 w-full'
                    />
                    <CardHeader>
                      <div className='flex items-start justify-between gap-2'>
                        <CardTitle>{item.name}</CardTitle>
                        <span className='font-semibold'>
                          {formatPrice(item.effectivePrice, currencyCode)}
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent className='space-y-3'>
                      {item.description && (
                        <p className='text-muted-foreground text-xs'>{item.description}</p>
                      )}
                      <div className='flex flex-wrap gap-1'>
                        {item.ingredientTags.map((t) => (
                          <Badge key={t} variant='secondary'>
                            {t}
                          </Badge>
                        ))}
                        {item.allergenFlags.map((a) => (
                          <Badge key={a} variant='outline'>
                            {a}
                          </Badge>
                        ))}
                      </div>
                      <div className='flex items-center justify-end gap-2'>
                        {qty > 0 && (
                          <>
                            <Button
                              size='xs'
                              variant='outline'
                              onPress={() => void updateItemQty(item, -1)}>
                              -
                            </Button>
                            <span className='font-semibold text-xs'>{qty}</span>
                          </>
                        )}
                        <Button
                          size='xs'
                          isDisabled={!item.isAvailable}
                          onPress={() => void updateItemQty(item, 1)}>
                          {item.isAvailable ? 'Add' : 'Sold Out'}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </CustomerShell>
  );
}
