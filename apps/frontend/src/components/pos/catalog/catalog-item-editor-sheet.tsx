import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { PosBranchCatalogResponse } from '@/api/models.generated';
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
import { api } from '@/lib/api-client';

export type PosCatalogItem = PosBranchCatalogResponse['items'][number];

type KdsTargetOption = PosCatalogItem['kdsTarget'];

const KDS_TARGETS: readonly {
  readonly value: KdsTargetOption;
  readonly label: string;
}[] = [
  {
    value: 'KITCHEN_SCREEN',
    label: 'Kitchen',
  },
  {
    value: 'BAR_PRINTER',
    label: 'Bar',
  },
  {
    value: 'PASTRY_STATION',
    label: 'Pastry',
  },
];

export function CatalogItemEditorSheet({
  branchId,
  item,
  categories,
  currencyCode,
}: {
  readonly branchId: string;
  readonly item: PosCatalogItem;
  readonly categories: PosBranchCatalogResponse['categories'];
  readonly currencyCode: string;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(item.name);
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const [description, setDescription] = useState(item.description ?? '');
  const [basePrice, setBasePrice] = useState(String(item.basePrice));
  const [vatRate, setVatRate] = useState(String(item.vatRate));
  const [kdsTarget, setKdsTarget] = useState<KdsTargetOption>(item.kdsTarget);
  const [tagsText, setTagsText] = useState(item.ingredientTags.join(', '));
  const [allergensText, setAllergensText] = useState(item.allergenFlags.join(', '));
  const [isActive, setIsActive] = useState(item.isActive);
  const [modifiers, setModifiers] = useState<
    Array<{
      id?: string;
      name: string;
      extraPrice: string;
    }>
  >(() =>
    item.modifiers.map((m) => ({
      id: m.id,
      name: m.name,
      extraPrice: String(m.extraPrice),
    })),
  );

  const invalidateCatalog = () =>
    qc.invalidateQueries({
      queryKey: [
        '/api/pos/catalog/branches/{branchId}/items',
        {
          path: {
            branchId,
          },
        },
      ],
    });

  const saveAllMutation = useMutation({
    mutationFn: async () => {
      await api.PATCH('/api/pos/catalog/items/{itemId}', {
        params: {
          path: {
            itemId: item.id,
          },
        },
        body: {
          categoryId,
          name: name.trim(),
          description: description.trim() || null,
          basePrice: Math.max(0, Number(basePrice) || 0),
          vatRate: Math.max(0, Math.min(100, Number(vatRate) || 0)),
          kdsTarget,
          ingredientTags: tagsText
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          allergenFlags: allergensText
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean),
          isActive,
          expectedRowVersion: item.rowVersion,
        },
      });

      const cleanMods = modifiers
        .filter((m) => m.name.trim().length > 0)
        .map((m) => ({
          ...(m.id
            ? {
                id: m.id,
              }
            : {}),
          name: m.name.trim(),
          extraPrice: Math.max(0, Number(m.extraPrice) || 0),
        }));

      await api.PUT('/api/pos/catalog/items/{itemId}/modifiers', {
        params: {
          path: {
            itemId: item.id,
          },
        },
        body: {
          modifiers: cleanMods,
        },
      });
    },
    onSuccess: () => void invalidateCatalog(),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await api.DELETE('/api/pos/catalog/items/{itemId}', {
        params: {
          path: {
            itemId: item.id,
          },
        },
      });
    },
    onSuccess: () => void invalidateCatalog(),
  });

  const errorMsg = saveAllMutation.error?.message ?? deleteMutation.error?.message;

  return (
    <SheetTrigger>
      <Button size='xs' variant='outline' className='gap-1'>
        <SlidersHorizontal className='size-3' />
        <span>Edit</span>
      </Button>
      <SheetContent side='right' className='w-full sm:max-w-md'>
        <SheetHeader className='border-b border-border pb-4'>
          <SheetTitle className='truncate'>Edit {item.name}</SheetTitle>
          <SheetDescription>
            Update item details, KDS routing, dietary tags, and modifier options.
          </SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs'>
          {errorMsg && <p className='text-destructive'>{errorMsg}</p>}

          <div className='space-y-1'>
            <label htmlFor={`edit-name-${item.id}`} className='font-medium'>
              Item Name
            </label>
            <Input
              id={`edit-name-${item.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className='grid gap-2.5 sm:grid-cols-2'>
            <div className='space-y-1'>
              <label htmlFor={`edit-cat-${item.id}`} className='font-medium'>
                Category
              </label>
              <select
                id={`edit-cat-${item.id}`}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className='h-9 w-full rounded-3xl border border-input bg-background px-3 text-xs'>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className='space-y-1'>
              <span className='font-medium'>KDS Station</span>
              <div className='flex gap-1'>
                {KDS_TARGETS.map((kt) => (
                  <Button
                    key={kt.value}
                    size='xs'
                    variant={kdsTarget === kt.value ? 'default' : 'outline'}
                    onPress={() => setKdsTarget(kt.value)}>
                    {kt.label}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className='grid grid-cols-2 gap-2.5'>
            <div className='space-y-1'>
              <label htmlFor={`edit-price-${item.id}`} className='font-medium'>
                Base Price ({currencyCode})
              </label>
              <Input
                id={`edit-price-${item.id}`}
                type='number'
                step='0.50'
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
              />
            </div>
            <div className='space-y-1'>
              <label htmlFor={`edit-vat-${item.id}`} className='font-medium'>
                VAT (%)
              </label>
              <Input
                id={`edit-vat-${item.id}`}
                type='number'
                step='1'
                value={vatRate}
                onChange={(e) => setVatRate(e.target.value)}
              />
            </div>
          </div>

          <div className='space-y-1'>
            <label htmlFor={`edit-desc-${item.id}`} className='font-medium'>
              Description
            </label>
            <Input
              id={`edit-desc-${item.id}`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder='Optional menu description'
            />
          </div>

          <div className='grid gap-2.5 sm:grid-cols-2'>
            <div className='space-y-1'>
              <label htmlFor={`edit-tags-${item.id}`} className='font-medium'>
                Tags (#halal, #vegan)
              </label>
              <Input
                id={`edit-tags-${item.id}`}
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </div>
            <div className='space-y-1'>
              <label htmlFor={`edit-allergens-${item.id}`} className='font-medium'>
                Allergens (GLUTEN, NUTS)
              </label>
              <Input
                id={`edit-allergens-${item.id}`}
                value={allergensText}
                onChange={(e) => setAllergensText(e.target.value)}
              />
            </div>
          </div>
          <div className='flex items-center justify-between rounded-2xl border border-border px-3 py-2'>
            <span className='font-medium'>Catalog Status</span>
            <Button
              size='xs'
              variant={isActive ? 'default' : 'outline'}
              onPress={() => setIsActive((v) => !v)}>
              {isActive ? 'Active' : 'Inactive'}
            </Button>
          </div>

          <div className='space-y-2 border-t border-border pt-3'>
            <div className='flex items-center justify-between'>
              <span className='font-semibold'>Modifiers ({modifiers.length})</span>
              <Button
                size='xs'
                variant='outline'
                className='gap-1'
                onPress={() =>
                  setModifiers((prev) => [
                    ...prev,
                    {
                      name: '',
                      extraPrice: '0.00',
                    },
                  ])
                }>
                <Plus className='size-3' />
                <span>Add Option</span>
              </Button>
            </div>
            {modifiers.map((mod, idx) => (
              <div key={mod.id ?? `new-${idx}`} className='flex items-center gap-1.5'>
                <Input
                  value={mod.name}
                  onChange={(e) =>
                    setModifiers((prev) =>
                      prev.map((m, i) =>
                        i === idx
                          ? {
                              ...m,
                              name: e.target.value,
                            }
                          : m,
                      ),
                    )
                  }
                  placeholder='Extra Cheese'
                  className='h-8 flex-1 text-xs'
                />
                <Input
                  type='number'
                  step='0.25'
                  value={mod.extraPrice}
                  onChange={(e) =>
                    setModifiers((prev) =>
                      prev.map((m, i) =>
                        i === idx
                          ? {
                              ...m,
                              extraPrice: e.target.value,
                            }
                          : m,
                      ),
                    )
                  }
                  placeholder='0.00'
                  className='h-8 w-20 text-xs'
                />
                <Button
                  size='icon-xs'
                  variant='ghost'
                  onPress={() => setModifiers((prev) => prev.filter((_, i) => i !== idx))}>
                  <Trash2 className='size-3 text-destructive' />
                </Button>
              </div>
            ))}
          </div>
        </div>

        <SheetFooter className='flex-row justify-between gap-2 border-t border-border pt-3'>
          <Button
            size='sm'
            variant='destructive'
            className='gap-1'
            onPress={() => deleteMutation.mutate()}
            isDisabled={deleteMutation.isPending}>
            <Trash2 className='size-3.5' />
            <span>Delete</span>
          </Button>
          <Button
            size='sm'
            className='flex-1 gap-1.5'
            onPress={() => saveAllMutation.mutate()}
            isDisabled={name.trim().length < 2 || saveAllMutation.isPending}>
            <Save className='size-3.5' />
            <span>{saveAllMutation.isPending ? 'Saving...' : 'Save Changes'}</span>
          </Button>
        </SheetFooter>
      </SheetContent>
    </SheetTrigger>
  );
}
