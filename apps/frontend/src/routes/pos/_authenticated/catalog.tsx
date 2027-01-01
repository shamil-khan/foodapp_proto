import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Plus, Search } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import type { PosBranchCatalogResponse } from '@/api/models.generated';
import { CatalogCategoriesTab } from '@/components/pos/catalog/catalog-categories-tab';
import { CatalogItemCard } from '@/components/pos/catalog/catalog-item-card';
import { CatalogPolicyTab } from '@/components/pos/catalog/catalog-policy-tab';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DiscountPresetsTab } from '@/features/pos-catalog/components/discount-presets-tab';
import { api } from '@/lib/api-client';
import { API_ROUTES, catalogKeys } from '@/lib/api-routes';
import { authStore } from '@/lib/auth-store';
import { PERMISSIONS } from '@/lib/permissions';

export const Route = createFileRoute('/pos/_authenticated/catalog')({
  component: PosCatalogPage,
});

function PosCatalogPage() {
  const qc = useQueryClient();
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSession);
  const branchId = session?.activeBranchId ?? '';
  const brandId = session?.brandId ?? '';

  const canManageBrandCatalog = authStore.hasPermission(PERMISSIONS.CATALOG_MENU_MANAGE);
  const canCreateLocalItem = authStore.hasPermission(PERMISSIONS.CATALOG_PRICE_UPDATE);
  const canApprovePrices = authStore.hasPermission(PERMISSIONS.CATALOG_PRICE_APPROVE);
  const canManageDiscountPresets = authStore.hasPermission(PERMISSIONS.DISCOUNT_PRESET_MANAGE);
  const canUpdateBrandSettings = authStore.hasPermission(PERMISSIONS.BRAND_SETTINGS_UPDATE);

  const [itemName, setItemName] = useState('');
  const [price, setPrice] = useState('10.00');
  const [categoryId, setCategoryId] = useState('');
  const [isBranchLocal, setIsBranchLocal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const catalogQuery = useQuery({
    queryKey: catalogKeys.branchItems(branchId),
    enabled: Boolean(branchId),
    queryFn: async () => {
      const { data } = await api.GET(API_ROUTES.CATALOG.BRANCH_ITEMS, {
        params: {
          path: {
            branchId,
          },
        },
      });
      return data as PosBranchCatalogResponse;
    },
  });

  const createItemMutation = useMutation({
    mutationFn: async () => {
      const targetCat = categoryId || catalogQuery.data?.categories[0]?.id;
      if (!targetCat) throw new Error('Create a menu category first');
      await api.POST('/api/pos/catalog/items', {
        body: {
          brandId,
          branchId: isBranchLocal ? branchId : null,
          categoryId: targetCat,
          name: itemName.trim(),
          basePrice: Number(price) || 0,
          vatRate: 20,
          isBranchLocal,
        },
      });
    },
    onSuccess: () => {
      setItemName('');
      void qc.invalidateQueries({
        queryKey: catalogKeys.branchItems(branchId),
      });
    },
  });

  const catalog = catalogQuery.data;
  const currencyCode = catalog?.currencyCode ?? 'GBP';
  const filteredItems = (catalog?.items ?? []).filter(
    (item) =>
      !searchTerm.trim() ||
      item.name.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
      item.categoryName.toLowerCase().includes(searchTerm.trim().toLowerCase()),
  );
  const canCreateItem =
    canManageBrandCatalog || (canCreateLocalItem && catalog?.policy.allowBranchLocalItems);

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <h1 className='font-bold text-xl'>Catalog, Pricing &amp; Floor Discounts</h1>
          <p className='text-muted-foreground text-xs'>
            Manage menu items, modifiers, branch price overrides, and register discount presets.
          </p>
        </div>
        {catalog && <Badge variant='outline'>Mode: {catalog.catalogSelectionMode}</Badge>}
      </div>

      <Tabs defaultValue='items'>
        <TabsList>
          <TabsTrigger value='items'>Items ({catalog?.items.length ?? 0})</TabsTrigger>
          <TabsTrigger value='categories'>
            Categories ({catalog?.categories.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value='discounts'>Floor Discounts</TabsTrigger>
          <TabsTrigger value='policy'>Pricing Policy</TabsTrigger>
        </TabsList>

        <TabsContent value='items' className='space-y-4'>
          {canCreateItem && catalog && (
            <Card size='sm'>
              <CardHeader>
                <CardTitle>Add Menu Item</CardTitle>
              </CardHeader>
              <CardContent className='flex flex-wrap items-center gap-2'>
                <div className='flex flex-wrap gap-1'>
                  {catalog.categories.map((c) => {
                    const activeId = categoryId || catalog.categories[0]?.id;
                    return (
                      <Button
                        key={c.id}
                        size='xs'
                        variant={activeId === c.id ? 'default' : 'outline'}
                        onPress={() => setCategoryId(c.id)}>
                        {c.name}
                      </Button>
                    );
                  })}
                </div>
                <Input
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder='New dish name'
                  className='max-w-xs text-xs'
                />
                <Input
                  type='number'
                  step='0.50'
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className='w-24 text-xs'
                />
                {canManageBrandCatalog ? (
                  <Button
                    size='xs'
                    variant={isBranchLocal ? 'default' : 'outline'}
                    onPress={() => setIsBranchLocal((v) => !v)}>
                    {isBranchLocal ? 'Branch-Local' : 'Brand-Wide'}
                  </Button>
                ) : (
                  <Badge variant='secondary'>Branch-Local</Badge>
                )}
                <Button
                  size='sm'
                  className='gap-1'
                  onPress={() => createItemMutation.mutate()}
                  isDisabled={!itemName.trim() || createItemMutation.isPending}>
                  <Plus className='size-3.5' />
                  <span>Add Item</span>
                </Button>
              </CardContent>
            </Card>
          )}

          <div className='relative max-w-sm'>
            <Search className='pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground' />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder='Filter items or categories...'
              className='pl-8 text-xs'
            />
          </div>

          <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
            {filteredItems.map((item) => (
              <CatalogItemCard
                key={item.id}
                branchId={branchId}
                item={item}
                categories={catalog?.categories ?? []}
                currencyCode={currencyCode}
                canEditItem={canManageBrandCatalog || item.isBranchLocal}
                canApprovePrices={canApprovePrices}
              />
            ))}
          </div>
        </TabsContent>

        <TabsContent value='categories'>
          {catalog && (
            <CatalogCategoriesTab
              brandId={brandId}
              branchId={branchId}
              categories={catalog.categories}
              canManageBrandCatalog={canManageBrandCatalog}
            />
          )}
        </TabsContent>

        <TabsContent value='discounts'>
          <DiscountPresetsTab
            currencyCode={currencyCode}
            canManagePresets={canManageDiscountPresets}
            canUpdateBrandSettings={canUpdateBrandSettings}
          />
        </TabsContent>

        <TabsContent value='policy'>
          {catalog && (
            <CatalogPolicyTab
              brandId={brandId}
              branchId={branchId}
              currencyCode={currencyCode}
              policy={catalog.policy}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
