import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { Clock, Plus, Search, Store, Utensils, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import type { DiscoveryDishItem } from '@/api/models.generated';
import { CustomerShell } from '@/components/storefront/customer-shell';
import { DishArtwork } from '@/components/storefront/dish-artwork';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { type CustomerBasketState, customerBasketStore } from '@/lib/customer-basket-store';
import { formatPrice } from '@/lib/format';
import { customerPreferencesStore } from '@/lib/idb-customer-store';

const POPULAR_TAGS = [
  '#halal',
  '#vegan',
  '#spicy',
  '#cheese',
  '#fresh',
] as const;

export const Route = createFileRoute('/')({
  beforeLoad: ({ context }) => {
    const lock = context.auth.getTerminalLock();
    if (lock?.isLocked) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  component: StorefrontDirectoryPage,
});

function DiscoveryDishCard({
  dish,
  inBasketQty,
  onAdjust,
}: {
  readonly dish: DiscoveryDishItem;
  readonly inBasketQty: number;
  readonly onAdjust: (delta: number) => void;
}) {
  return (
    <Card className='flex h-full flex-col overflow-hidden pt-0 transition hover:bg-muted/40'>
      <Link
        to='/$brandHandle/$city/$branch'
        params={{
          brandHandle: dish.brandHandle,
          city: dish.cityKey,
          branch: dish.branchKey,
        }}
        className='block'>
        <DishArtwork
          imageUrl={dish.imageUrl}
          categoryName={dish.categoryName}
          itemName={dish.name}
          tags={dish.ingredientTags}
          className='h-36 w-full'
        />
      </Link>
      <CardHeader>
        <div className='flex items-start justify-between gap-2'>
          <Link
            to='/$brandHandle/$city/$branch'
            params={{
              brandHandle: dish.brandHandle,
              city: dish.cityKey,
              branch: dish.branchKey,
            }}
            className='hover:underline'>
            <CardTitle>{dish.name}</CardTitle>
          </Link>
          <span className='font-semibold text-sm'>
            {formatPrice(dish.effectivePrice, dish.currencyCode)}
          </span>
        </div>
        <CardDescription>
          {dish.brandName} • {dish.city}
        </CardDescription>
      </CardHeader>
      <CardContent className='mt-auto space-y-3'>
        {dish.description && (
          <p className='line-clamp-2 text-muted-foreground text-xs'>{dish.description}</p>
        )}
        <div className='flex items-center justify-between gap-2 pt-1'>
          <div className='flex flex-wrap items-center gap-1.5'>
            <Badge variant='secondary'>
              <Clock className='size-3' />
              {dish.averagePrepTimeMinutes}m
            </Badge>
            {dish.ingredientTags.slice(0, 1).map((t) => (
              <Badge key={t} variant='outline'>
                {t}
              </Badge>
            ))}
          </div>

          {inBasketQty > 0 ? (
            <div className='flex items-center gap-1.5'>
              <Button size='icon-xs' variant='outline' onPress={() => onAdjust(-1)}>
                -
              </Button>
              <span className='w-4 text-center font-semibold text-xs'>{inBasketQty}</span>
              <Button size='icon-xs' onPress={() => onAdjust(1)}>
                +
              </Button>
            </div>
          ) : (
            <Button size='xs' onPress={() => onAdjust(1)}>
              <Plus className='size-3' />
              Add
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyDiscoveryFallback({
  basket,
  lockedBranchId,
  fallbackDish,
  onClearLock,
}: {
  readonly basket: CustomerBasketState;
  readonly lockedBranchId: string | undefined;
  readonly fallbackDish: DiscoveryDishItem | undefined;
  readonly onClearLock: () => void;
}) {
  if (!lockedBranchId) {
    return (
      <div className='rounded-4xl border border-border bg-card p-6 text-muted-foreground text-sm'>
        No dishes matched your current filter.
      </div>
    );
  }

  return (
    <div className='space-y-3 rounded-4xl border border-border bg-card p-6 text-sm'>
      <p className='font-medium'>
        No matches found in {basket.brandName} — {basket.branchName}.
      </p>
      <div className='flex flex-wrap gap-2'>
        <Button
          size='xs'
          variant='outline'
          onPress={() => {
            void customerBasketStore.clearBasket();
            onClearLock();
          }}>
          Clear {basket.brandName} basket &amp; search all kitchens
        </Button>
        {fallbackDish && (
          <Button
            size='xs'
            onPress={() => {
              onClearLock();
              void customerBasketStore.addOrIncrementItem({
                branch: {
                  branchId: fallbackDish.branchId,
                  brandHandle: fallbackDish.brandHandle,
                  brandName: fallbackDish.brandName,
                  currencyCode: fallbackDish.currencyCode,
                  branchName: fallbackDish.branchName,
                  cityKey: fallbackDish.cityKey,
                  branchKey: fallbackDish.branchKey,
                },
                item: {
                  catalogItemId: fallbackDish.id,
                  name: fallbackDish.name,
                  unitPrice: fallbackDish.effectivePrice,
                  imageUrl: fallbackDish.imageUrl,
                },
                delta: 1,
              });
            }}>
            Switch to {fallbackDish.brandName} ({fallbackDish.name})
          </Button>
        )}
      </div>
    </div>
  );
}

function StorefrontDirectoryPage() {
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [branchFilterDisabled, setBranchFilterDisabled] = useState(false);

  const customerState = useSyncExternalStore(
    customerPreferencesStore.subscribe,
    customerPreferencesStore.getSnapshot,
  );
  const basket = useSyncExternalStore(
    customerBasketStore.subscribe,
    customerBasketStore.getSnapshot,
  );

  const hasActiveBasket = Boolean(basket.branchId && basket.lines.length > 0);
  const lockedBranchId =
    hasActiveBasket && !branchFilterDisabled ? (basket.branchId ?? undefined) : undefined;

  const dishesQuery = useQuery(
    apiQueries.getApiCatalogDiscoveryItems({
      query: {
        take: 30,
        q: search.trim() || undefined,
        tag: selectedTag ?? undefined,
        branchId: lockedBranchId,
      },
    }),
  );
  const dishes = dishesQuery.data?.data?.items ?? [];

  const fallbackQuery = useQuery({
    ...apiQueries.getApiCatalogDiscoveryItems({
      query: {
        take: 3,
        q: search.trim() || undefined,
        tag: selectedTag ?? undefined,
      },
    }),
    enabled: Boolean(lockedBranchId) && !dishesQuery.isLoading && dishes.length === 0,
  });
  const fallbackDish = fallbackQuery.data?.data?.items?.[0];

  const getQtyForDish = (dish: DiscoveryDishItem) =>
    basket.branchId === dish.branchId
      ? (basket.lines.find((l) => l.catalogItemId === dish.id)?.quantity ?? 0)
      : 0;

  const adjustDish = (dish: DiscoveryDishItem, delta: number) => {
    setBranchFilterDisabled(false);
    void customerBasketStore.addOrIncrementItem({
      branch: {
        branchId: dish.branchId,
        brandHandle: dish.brandHandle,
        brandName: dish.brandName,
        currencyCode: dish.currencyCode,
        branchName: dish.branchName,
        cityKey: dish.cityKey,
        branchKey: dish.branchKey,
      },
      item: {
        catalogItemId: dish.id,
        name: dish.name,
        unitPrice: dish.effectivePrice,
        imageUrl: dish.imageUrl,
      },
      delta,
    });
  };

  return (
    <CustomerShell>
      <div className='space-y-6'>
        <header className='flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4'>
          <div>
            <h1 className='font-bold text-2xl tracking-tight'>Discover Fresh Dishes</h1>
            <p className='text-muted-foreground text-sm'>
              Delivering to{' '}
              <span className='font-semibold text-foreground'>
                {customerState.activeLocation.label}
              </span>
            </p>
          </div>
          <Link
            to='/search-restaurants'
            className='inline-flex items-center gap-1.5 rounded-full bg-secondary px-4 py-2 font-medium text-secondary-foreground text-xs hover:opacity-90'>
            <Store className='size-3.5' />
            <span>Search Restaurants</span>
          </Link>
        </header>

        <div className='space-y-3'>
          <div className='flex flex-col gap-3 sm:flex-row sm:items-center'>
            <div className='relative max-w-md flex-1'>
              <Search className='pointer-events-none absolute top-2.5 left-3.5 size-4 text-muted-foreground' />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  lockedBranchId
                    ? `Search in ${basket.brandName ?? 'active kitchen'}...`
                    : 'Search dishes, #tags, or kitchens...'
                }
                className='pl-10'
                aria-label='Search dishes'
              />
            </div>
            <div className='flex flex-wrap gap-1.5'>
              {POPULAR_TAGS.map((tag) => (
                <Button
                  key={tag}
                  size='xs'
                  variant={selectedTag === tag ? 'default' : 'outline'}
                  onPress={() => setSelectedTag((prev) => (prev === tag ? null : tag))}>
                  {tag}
                </Button>
              ))}
            </div>
          </div>

          {lockedBranchId && (
            <div className='flex flex-wrap items-center gap-2'>
              <Badge variant='default' className='gap-1.5 py-1 pr-1.5 pl-3'>
                <span>
                  Searching in {basket.brandName} — {basket.branchName}
                </span>
                <button
                  type='button'
                  aria-label='Clear branch filter'
                  onClick={() => setBranchFilterDisabled(true)}
                  className='rounded-full p-0.5 hover:bg-background/20'>
                  <X className='size-3' />
                </button>
              </Badge>
            </div>
          )}
        </div>

        <section className='space-y-3'>
          <h2 className='flex items-center gap-2 font-semibold text-lg'>
            <Utensils className='size-5 text-primary' />
            <span>
              {lockedBranchId
                ? `${basket.brandName} Menu (${dishes.length})`
                : `Available Dishes (${dishes.length})`}
            </span>
          </h2>

          {dishes.length === 0 ? (
            <EmptyDiscoveryFallback
              basket={basket}
              lockedBranchId={lockedBranchId}
              fallbackDish={fallbackDish}
              onClearLock={() => setBranchFilterDisabled(false)}
            />
          ) : (
            <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
              {dishes.map((dish) => (
                <DiscoveryDishCard
                  key={`${dish.branchId}-${dish.id}`}
                  dish={dish}
                  inBasketQty={getQtyForDish(dish)}
                  onAdjust={(delta) => adjustDish(dish, delta)}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </CustomerShell>
  );
}
