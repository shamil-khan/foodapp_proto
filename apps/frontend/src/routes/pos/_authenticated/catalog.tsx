import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { FolderTree, Plus, Search, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useState } from 'react';
import { apiQueries } from '@/api/endpoints.generated';
import { CatalogCategoriesTab } from '@/components/pos/catalog/catalog-categories-tab';
import { CatalogItemCard } from '@/components/pos/catalog/catalog-item-card';
import { CatalogPolicyTab } from '@/components/pos/catalog/catalog-policy-tab';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api-client';
import { authStore } from '@/lib/auth-store';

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
  loader: ({ context }) => {
    const branchId = context.auth.getSession()?.activeBranchId ?? '';
    return context.queryClient.ensureQueryData(
      apiQueries.getApiPosCatalogBranchesByBranchIdItems({
        path: {
          branchId,
        },
      }),
    );
  },
  component: PosCatalogPage,
});

function PosCatalogPage() {
  const { session } = Route.useRouteContext();
  const qc = useQueryClient();
  const branchId = session.activeBranchId ?? '';

  const { data: resp } = useSuspenseQuery(
    apiQueries.getApiPosCatalogBranchesByBranchIdItems({
      path: {
        branchId,
      },
    }),
  );

  const catalog = resp.data;
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('12.50');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newTags, setNewTags] = useState('#halal, #fresh');
  const [itemScope, setItemScope] = useState<'LOCAL' | 'BRAND'>('LOCAL');

  const createItemMutation = useMutation({
    mutationFn: async () => {
      if (!catalog) return;
      const targetCategoryId = newCategoryId || catalog.categories[0]?.id;
      if (!targetCategoryId) throw new Error('Create a menu category first.');
      const targetBranchId =
        catalog.canManageBrandCatalog && itemScope === 'BRAND' ? null : branchId;

      await api.POST('/api/pos/catalog/items', {
        body: {
          brandId: catalog.brandId,
          categoryId: targetCategoryId,
          branchId: targetBranchId,
          name: newName.trim(),
          basePrice: Math.max(0, Number(newPrice) || 0),
          ingredientTags: newTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        },
      });
    },
    onSuccess: () => {
      setNewName('');
      void qc.invalidateQueries({
        queryKey: [
          '/api/pos/catalog/branches/{branchId}/items',
          {
            path: {
              branchId,
            },
          },
        ],
      });
    },
  });

  if (!catalog) return null;

  const canCreateItem = catalog.canManageBrandCatalog || catalog.canManageBranchLocalItems;
  const pendingCount = catalog.items.filter((i) => i.override.approvalStatus === 'PENDING').length;

  const filteredItems = catalog.items.filter((item) => {
    if (selectedCategoryId !== 'ALL' && item.categoryId !== selectedCategoryId) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.categoryName.toLowerCase().includes(q) ||
      item.ingredientTags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className='mx-auto max-w-6xl space-y-4'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <h1 className='font-bold text-xl'>Menu &amp; Pricing — {catalog.branchName}</h1>
          <p className='text-muted-foreground text-xs'>
            Mode: {catalog.menuSelectionMode.replaceAll('_', ' ')} • Policy:{' '}
            {catalog.pricingPolicy.menuPricingMode}
          </p>
        </div>
        {pendingCount > 0 && <Badge variant='secondary'>{pendingCount} Pending Price Review</Badge>}
      </header>

      <Tabs defaultSelectedKey='items'>
        <TabsList className='w-full overflow-x-auto sm:w-fit'>
          <TabsTrigger id='items' className='gap-1.5'>
            <UtensilsCrossed className='size-3.5' />
            <span>Items ({catalog.items.length})</span>
          </TabsTrigger>
          <TabsTrigger id='categories' className='gap-1.5'>
            <FolderTree className='size-3.5' />
            <span>Categories ({catalog.categories.length})</span>
          </TabsTrigger>
          <TabsTrigger id='policy' className='gap-1.5'>
            <ShieldCheck className='size-3.5' />
            <span>Policy</span>
          </TabsTrigger>
        </TabsList>
        <TabsContent id='items' className='space-y-4 pt-2'>
          {canCreateItem && (
            <Card size='sm'>
              <CardHeader>
                <CardTitle>Add Menu Item</CardTitle>
              </CardHeader>
              <CardContent className='space-y-3'>
                {createItemMutation.isError && (
                  <p className='text-destructive text-xs'>{createItemMutation.error.message}</p>
                )}
                <div className='flex flex-wrap items-center gap-2'>
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder='Dish name'
                    className='max-w-48'
                  />
                  <select
                    aria-label='Category'
                    value={newCategoryId || catalog.categories[0]?.id || ''}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    className='h-9 rounded-full border border-input bg-background px-3 text-xs'>
                    {catalog.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    type='number'
                    step='0.50'
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder='Price'
                    className='w-24'
                  />
                  <Input
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                    placeholder='#tags'
                    className='max-w-40'
                  />
                  {catalog.canManageBrandCatalog && (
                    <div className='flex gap-1'>
                      {(
                        [
                          'LOCAL',
                          'BRAND',
                        ] as const
                      ).map((sc) => (
                        <Button
                          key={sc}
                          size='xs'
                          variant={itemScope === sc ? 'default' : 'outline'}
                          onPress={() => setItemScope(sc)}>
                          {sc === 'LOCAL' ? 'Branch Local' : 'Brand-Wide'}
                        </Button>
                      ))}
                    </div>
                  )}
                  <Button
                    size='sm'
                    className='gap-1'
                    onPress={() => createItemMutation.mutate()}
                    isDisabled={newName.trim().length < 2 || createItemMutation.isPending}>
                    <Plus className='size-3.5' />
                    <span>Add Item</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <div className='flex flex-col gap-2 sm:flex-row sm:items-center'>
            <div className='relative max-w-xs flex-1'>
              <Search className='pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground' />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder='Search items or #tags...'
                className='pl-9'
              />
            </div>
            <div className='flex gap-1.5 overflow-x-auto pb-1'>
              <Button
                size='xs'
                variant={selectedCategoryId === 'ALL' ? 'default' : 'outline'}
                onPress={() => setSelectedCategoryId('ALL')}>
                All ({catalog.items.length})
              </Button>
              {catalog.categories.map((cat) => (
                <Button
                  key={cat.id}
                  size='xs'
                  variant={selectedCategoryId === cat.id ? 'default' : 'outline'}
                  onPress={() => setSelectedCategoryId(cat.id)}>
                  {cat.name}
                </Button>
              ))}
            </div>
          </div>

          <div className='grid gap-3 md:grid-cols-2'>
            {filteredItems.map((item) => (
              <CatalogItemCard
                key={item.id}
                branchId={branchId}
                item={item}
                categories={catalog.categories}
                currencyCode={catalog.currencyCode}
                canEditItem={
                  catalog.canManageBrandCatalog ||
                  (item.isBranchLocal && catalog.canManageBranchLocalItems)
                }
                canApprovePrices={catalog.canApprovePrices}
              />
            ))}
          </div>
        </TabsContent>

        <TabsContent id='categories' className='pt-2'>
          <CatalogCategoriesTab
            brandId={catalog.brandId}
            branchId={branchId}
            categories={catalog.categories}
            canManageBrandCatalog={catalog.canManageBrandCatalog}
          />
        </TabsContent>

        <TabsContent id='policy' className='pt-2'>
          <CatalogPolicyTab
            brandId={catalog.brandId}
            branchId={branchId}
            currencyCode={catalog.currencyCode}
            policy={catalog.pricingPolicy}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
