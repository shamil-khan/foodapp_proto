import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';
import { formatPrice } from '@/lib/format';

interface MenuSnapshot {
  currencyCode?: string;
  categories: Array<{
    id: string;
    name: string;
    items: Array<{
      id: string;
      name: string;
      basePrice: number | string;
      effectivePrice?: number | string;
      isAvailable?: boolean;
      ingredientTags?: string[];
    }>;
  }>;
}

export const Route = createFileRoute('/pos/_authenticated/catalog')({
  beforeLoad: () => {
    if (
      !authStore.hasAnyPermission(
        'catalog:items:manage',
        'catalog:price:update',
        'catalog:price:approve',
        'pricing:policy:manage',
      )
    ) {
      throw redirect({
        to: '/pos',
      });
    }
  },
  component: PosCatalogPage,
});

function PosCatalogPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const branchId = session.activeBranchId ?? '';

  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('12.50');
  const [itemTags, setItemTags] = useState('#halal,#fresh');
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});

  const categoriesQuery = useQuery({
    queryKey: [
      '/api/pos/catalog/categories',
    ],
    queryFn: async () => {
      const { data } = await api.GET('/api/pos/catalog/categories');
      return (data?.categories ?? []) as Array<{
        id: string;
        name: string;
      }>;
    },
  });

  const menuQuery = useQuery({
    queryKey: [
      'pos-catalog-menu',
      branchId,
    ],
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data } = await api.GET('/api/catalog/branches/{branchId}/menu', {
        params: {
          path: {
            branchId,
          },
        },
      });
      return data as unknown as MenuSnapshot;
    },
  });

  const createItemMutation = useMutation({
    mutationFn: async () => {
      const firstCatId = categoriesQuery.data?.[0]?.id;
      if (!firstCatId) throw new Error('No menu category available');
      await api.POST('/api/pos/catalog/items', {
        body: {
          categoryId: firstCatId,
          branchId,
          name: itemName.trim(),
          basePrice: Number(itemPrice) || 10,
          ingredientTags: itemTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        },
      });
    },
    onSuccess: () => {
      setItemName('');
      void qc.invalidateQueries({
        queryKey: [
          'pos-catalog-menu',
          branchId,
        ],
      });
    },
  });

  const overrideMutation = useMutation({
    mutationFn: async (params: {
      itemId: string;
      proposedPrice?: number;
      isAvailable?: boolean;
    }) => {
      await api.PUT('/api/pos/catalog/branches/{branchId}/menu/{itemId}', {
        params: {
          path: {
            branchId,
            itemId: params.itemId,
          },
        },
        body: {
          proposedPrice: params.proposedPrice,
          isAvailable: params.isAvailable,
        },
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: [
          'pos-catalog-menu',
          branchId,
        ],
      });
    },
  });

  const canCreateItem = authStore.hasPermission('catalog:items:manage');
  const canUpdatePrice = authStore.hasPermission('catalog:price:update');
  const currencyCode = menuQuery.data?.currencyCode;

  return (
    <div className='mx-auto max-w-5xl space-y-6'>
      <h1 className='text-xl font-bold'>Branch Catalog & Pricing Overrides</h1>

      {(createItemMutation.isError || overrideMutation.isError) && (
        <p className='text-xs text-destructive'>
          {createItemMutation.error?.message ?? overrideMutation.error?.message}
        </p>
      )}

      {canCreateItem && (
        <Card size='sm'>
          <CardHeader>
            <CardTitle>Add Branch Menu Item</CardTitle>
          </CardHeader>
          <CardContent className='flex flex-wrap items-center gap-2'>
            <Input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder='Item name'
              className='max-w-xs'
            />
            <Input
              type='number'
              step='0.50'
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
              placeholder='Price'
              className='w-28'
            />
            <Input
              value={itemTags}
              onChange={(e) => setItemTags(e.target.value)}
              placeholder='#tags'
              className='max-w-xs'
            />
            <Button
              size='sm'
              onPress={() => createItemMutation.mutate()}
              isDisabled={!itemName.trim() || createItemMutation.isPending}>
              Create Item
            </Button>
          </CardContent>
        </Card>
      )}

      {(menuQuery.data?.categories ?? []).map((cat) => (
        <section key={cat.id} className='space-y-2.5'>
          <h2 className='text-sm font-semibold text-muted-foreground'>{cat.name}</h2>
          <div className='grid gap-3 md:grid-cols-2'>
            {cat.items.map((item) => (
              <Card key={item.id} size='sm'>
                <CardHeader>
                  <div className='flex items-center justify-between'>
                    <CardTitle>{item.name}</CardTitle>
                    <Badge variant='secondary'>
                      {formatPrice(item.effectivePrice ?? item.basePrice, currencyCode)}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className='flex flex-wrap items-center gap-2'>
                  {canUpdatePrice && (
                    <>
                      <Input
                        type='number'
                        step='0.50'
                        value={priceDrafts[item.id] ?? ''}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        placeholder='New price'
                        className='h-7 w-24 text-xs'
                      />
                      <Button
                        size='xs'
                        onPress={() =>
                          overrideMutation.mutate({
                            itemId: item.id,
                            proposedPrice: Number(priceDrafts[item.id]),
                          })
                        }
                        isDisabled={!priceDrafts[item.id] || overrideMutation.isPending}>
                        Update Price
                      </Button>
                    </>
                  )}
                  <Button
                    size='xs'
                    variant='outline'
                    onPress={() =>
                      overrideMutation.mutate({
                        itemId: item.id,
                        isAvailable: item.isAvailable === false,
                      })
                    }>
                    {item.isAvailable === false ? 'Mark Available' : 'Mark Sold Out'}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
